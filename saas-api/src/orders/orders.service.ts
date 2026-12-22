import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ORDER_STATUSES, ORDER_STATUS_LABELS, ORDER_TRANSITIONS, OrderInput, OrderStatus, type ManageOrder, type OrderReceipt, type OrderSummary, type PaymentStatus, type TransferInfo } from '@saas/schema';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { enqueueAlert } from '../alerts/enqueue';
import { ApiError, badRequest, notFound } from '../common/errors';
import { IpLimiter } from '../common/ip-limiter';
import { limitOffset, pageAt, readPaging } from '../common/paging';
import { SHOWN, assertLive } from '../content/content.service';
import { customerFor } from '../customers/link';
import { DbService } from '../db/db.service';
import { sepayQrUrl } from '../payments/sepay';
import { ORDER_OPTIONS } from '../tokens';
import { newOrderCode, transferContent } from './code';

export interface OrderOptions {
  /** Số lần gửi đơn tối đa từ một địa chỉ IP trong một cửa sổ (đếm trong bộ nhớ tiến trình). */
  perIp: number;
  ipWindowSeconds: number;
  /** Số đơn mới tối đa một số điện thoại đặt cho một shop trong 1 giờ (đếm trong DB). */
  perPhonePerHour: number;
}

const tooMany = () => new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_ORDERS', 'Bạn đặt quá nhiều đơn trong thời gian ngắn. Vui lòng thử lại sau.');

const ORDER_SELECT = `
  SELECT o.id, o.code, o.status, o.total, o.payment_method, o.paid_amount, o.created_at, o.customer_name, o.customer_phone, o.customer_address, o.note,
         (SELECT json_agg(json_build_object('productId', i.product_id, 'name', i.name, 'variant', i.variant, 'unit', i.unit, 'price', i.price, 'quantity', i.quantity) ORDER BY i.position)
          FROM order_items i WHERE i.order_id = o.id) AS items,
         p.bank_code, p.account_number, p.account_name
  FROM orders o LEFT JOIN payment_accounts p ON p.merchant_id = o.merchant_id`;

function paymentStatus(total: number, paid: number): PaymentStatus {
  if (total > 0 && paid >= total) return 'paid';
  return paid > 0 ? 'partial' : 'unpaid';
}

/** Hướng dẫn chuyển khoản cho đơn còn thiếu tiền, theo tài khoản shop đang cài. */
function transfer(r: any): TransferInfo | undefined {
  const amount = Number(r.total) - Number(r.paid_amount);
  if (r.payment_method !== 'bank' || r.status === 'cancelled' || amount <= 0 || !r.account_number) return undefined;
  const content = transferContent(r.code);
  return {
    bankCode: r.bank_code,
    accountNumber: r.account_number,
    accountName: r.account_name,
    amount,
    content,
    qrImageUrl: sepayQrUrl(r.bank_code, r.account_number, amount, content),
  };
}

function receipt(r: any): OrderReceipt {
  return {
    code: r.code,
    status: r.status,
    total: Number(r.total),
    createdAt: new Date(r.created_at).toISOString(),
    items: (r.items as any[]).map(({ unit, variant, ...i }) => ({ ...i, ...(variant ? { variant } : {}), ...(unit ? { unit } : {}) })),
    paymentMethod: r.payment_method,
    paymentStatus: paymentStatus(Number(r.total), Number(r.paid_amount)),
    paidAmount: Number(r.paid_amount),
  };
}

function manageView(r: any): ManageOrder {
  return {
    id: r.id,
    ...receipt(r),
    customer: { name: r.customer_name, phone: r.customer_phone, address: r.customer_address },
    ...(r.note ? { note: r.note } : {}),
  };
}

/** Đơn mới nhất của một khách, cho trang chi tiết khách hàng. */
export async function ordersOfCustomer(c: PoolClient, customerId: string, limit: number): Promise<ManageOrder[]> {
  const r = await c.query(`${ORDER_SELECT} WHERE o.customer_id = $1 ORDER BY o.id DESC LIMIT $2`, [customerId, limit]);
  return r.rows.map(manageView);
}

@Injectable()
export class OrdersService {
  private readonly limiter: IpLimiter;

  constructor(
    private readonly db: DbService,
    @Inject(ORDER_OPTIONS) private readonly opts: OrderOptions,
  ) {
    this.limiter = new IpLimiter(opts.perIp, opts.ipWindowSeconds, tooMany);
  }

  private async byRef(c: PoolClient, clientRef: string): Promise<OrderReceipt | undefined> {
    const r = await c.query(`${ORDER_SELECT} WHERE o.client_ref = $1`, [clientRef]);
    const row = r.rows[0];
    if (!row) return undefined;
    const info = transfer(row);
    return { ...receipt(row), ...(info ? { transfer: info } : {}) };
  }

  place(merchantId: string, ip: string, body: unknown): Promise<OrderReceipt> {
    this.limiter.hit(ip);
    const parsed = OrderInput.safeParse(body);
    if (!parsed.success) {
      throw badRequest(
        'Thông tin đặt hàng chưa đúng',
        parsed.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })),
      );
    }
    const order = parsed.data;
    return this.db.withMerchant(merchantId, async (c) => {
      await assertLive(c, merchantId);
      // Khóa theo mã thiết bị và theo số điện thoại: gửi song song không tạo trùng đơn, không vượt hạn mức.
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`order:${merchantId}:${order.customer.phone}`]);
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`order-ref:${merchantId}:${order.clientRef}`]);
      const existing = await this.byRef(c, order.clientRef);
      if (existing) return existing;

      const recent = await c.query("SELECT count(*)::int AS n FROM orders WHERE customer_phone = $1 AND created_at > now() - interval '1 hour'", [
        order.customer.phone,
      ]);
      if (recent.rows[0].n >= this.opts.perPhonePerHour) throw tooMany();

      const found = await c.query(
        `SELECT i.id, i.title, i.data FROM content_items i WHERE i.id = ANY($1::uuid[]) AND i.kind = 'product' AND ${SHOWN}`,
        [order.items.map((i) => i.productId)],
      );
      const products = new Map<string, any>(found.rows.map((r) => [r.id, r]));
      // Mỗi dòng phải khớp sản phẩm đang bán và đúng biến thể: sản phẩm có biến thể thì bắt buộc chọn, không có thì không được kèm.
      const lines: { productId: string; variantId: string | null; variant: string | null; name: string; unit: string | null; price: number; quantity: number }[] = [];
      const missing: { path: (string | number)[]; message: string }[] = [];
      for (const [n, it] of order.items.entries()) {
        const p = products.get(it.productId);
        const variants = ((p?.data.variants as { id: string; name: string; price: number }[] | undefined) ?? []);
        const v = it.variantId ? variants.find((x) => x.id === it.variantId) : undefined;
        if (!p || (variants.length > 0 ? !v : it.variantId !== undefined)) {
          missing.push({ path: ['items', n], message: it.productId });
          continue;
        }
        lines.push({
          productId: it.productId,
          variantId: v?.id ?? null,
          variant: v?.name ?? null,
          name: p.title as string,
          unit: (p.data.unit as string) ?? null,
          price: v ? v.price : (p.data.price as number),
          quantity: it.quantity,
        });
      }
      if (missing.length) {
        throw new ApiError(HttpStatus.CONFLICT, 'ITEM_UNAVAILABLE', 'Có sản phẩm không còn bán hoặc đã đổi lựa chọn. Xem lại giỏ hàng rồi đặt lại.', missing);
      }
      const total = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
      if (total !== order.expectedTotal) {
        throw new ApiError(HttpStatus.CONFLICT, 'PRICE_CHANGED', 'Giá vừa thay đổi. Kiểm tra lại tổng tiền rồi đặt lại.');
      }

      if (order.paymentMethod === 'bank') {
        // FOR SHARE: shop đổi tài khoản phải chờ đơn này xong, nên tài khoản khách vừa thấy luôn còn nhận được tiền.
        const ready = total > 0 && (await c.query('SELECT 1 FROM payment_accounts FOR SHARE')).rowCount;
        if (!ready) {
          throw new ApiError(HttpStatus.CONFLICT, 'PAYMENT_UNAVAILABLE', 'Cửa hàng chưa nhận chuyển khoản cho đơn này. Chọn trả tiền khi nhận hàng rồi đặt lại.');
        }
      }

      const customerId = await customerFor(c, merchantId, order.customer);
      const id = uuidv7();
      // clock_timestamp, không dùng now(): now() là lúc mở transaction, có thể trước khi shop đổi tài khoản mà đơn phải chờ khóa.
      await c.query(
        `INSERT INTO orders (id, merchant_id, code, client_ref, customer_name, customer_phone, customer_address, note, total, payment_method, customer_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, clock_timestamp())`,
        [id, merchantId, newOrderCode(), order.clientRef, order.customer.name, order.customer.phone, order.customer.address, order.note || null, total, order.paymentMethod, customerId],
      );
      for (const [n, l] of lines.entries()) {
        await c.query(
          'INSERT INTO order_items (order_id, merchant_id, position, product_id, variant_id, variant, name, unit, price, quantity) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',
          [id, merchantId, n, l.productId, l.variantId, l.variant, l.name, l.unit, l.price, l.quantity],
        );
      }
      await enqueueAlert(c, merchantId, 'order_new', id);
      return (await this.byRef(c, order.clientRef))!;
    });
  }

  /** Thiết bị đã đặt xem lại đơn bằng mã ngẫu nhiên của chính nó. */
  receiptByRef(merchantId: string, clientRef: string): Promise<OrderReceipt> {
    return this.db.withMerchant(merchantId, async (c) => {
      await assertLive(c, merchantId);
      const found = await this.byRef(c, clientRef);
      if (!found) throw notFound('Không tìm thấy đơn hàng');
      return found;
    });
  }

  list(merchantId: string, status: string | undefined, query: unknown) {
    if (status !== undefined && !(ORDER_STATUSES as readonly string[]).includes(status)) throw badRequest('Trạng thái không hợp lệ');
    const wanted = readPaging(query);
    return this.db.withMerchant(merchantId, async (c) => {
      const counts = await c.query<{ total: number; fresh: number }>(
        "SELECT count(*) FILTER (WHERE $1::text IS NULL OR status = $1)::int AS total, count(*) FILTER (WHERE status = 'new')::int AS fresh FROM orders",
        [status ?? null],
      );
      const { total, fresh } = counts.rows[0]!;
      const at = pageAt(wanted, total);
      // Chọn mã của trang trước rồi mới gom món: trang sâu không phải gom món của các đơn bị bỏ qua.
      const { rows } = await c.query(
        `${ORDER_SELECT} WHERE o.id IN (SELECT id FROM orders WHERE $1::text IS NULL OR status = $1 ORDER BY id DESC LIMIT $2 OFFSET $3) ORDER BY o.id DESC`,
        [status ?? null, ...limitOffset(at)],
      );
      return { items: rows.map(manageView), newCount: fresh, ...at };
    });
  }

  /** Số đơn chờ xác nhận và đơn mới nhất, cho Portal báo đơn mới. */
  summary(merchantId: string): Promise<OrderSummary> {
    return this.db.withMerchant(merchantId, async (c) => {
      const count = await c.query("SELECT count(*)::int AS n FROM orders WHERE status = 'new'");
      const last = (await c.query('SELECT id, code, total, status FROM orders ORDER BY id DESC LIMIT 1')).rows[0];
      return {
        newCount: count.rows[0].n as number,
        ...(last ? { latest: { id: last.id, code: last.code, total: Number(last.total), status: last.status } } : {}),
      };
    });
  }

  setStatus(merchantId: string, id: string, body: unknown): Promise<ManageOrder> {
    const next = OrderStatus.safeParse((body as { status?: unknown } | null)?.status);
    if (!next.success) throw badRequest('Trạng thái không hợp lệ');
    return this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [id]);
      if (!r.rows[0]) throw notFound('Không tìm thấy đơn hàng');
      const from = r.rows[0].status as OrderStatus;
      if (!ORDER_TRANSITIONS[from].includes(next.data)) {
        throw new ApiError(
          HttpStatus.CONFLICT,
          'INVALID_TRANSITION',
          `Đơn đang ở trạng thái "${ORDER_STATUS_LABELS[from]}", không chuyển được sang "${ORDER_STATUS_LABELS[next.data]}". Tải lại để xem trạng thái mới nhất.`,
        );
      }
      await c.query('UPDATE orders SET status = $2, updated_at = now() WHERE id = $1', [id, next.data]);
      const out = await c.query(`${ORDER_SELECT} WHERE o.id = $1`, [id]);
      return manageView(out.rows[0]);
    });
  }
}
