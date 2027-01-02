import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { GATEWAY_LABELS, ORDER_STATUSES, ORDER_STATUS_LABELS, OrderInput, OrderStatus, QuoteInput, isGateway, nextStatuses, type ManageOrder, type OrderQuote, type OrderReceipt, type PickupBranch, type OrderSummary, type PaymentStatus, type TransferInfo } from '@saas/schema';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import type { ZodError } from 'zod';
import { enqueueAlert } from '../alerts/enqueue';
import type { Channel } from '../common/channel';
import { ApiError, badRequest, notFound } from '../common/errors';
import { IpLimiter } from '../common/ip-limiter';
import { limitOffset, pageAt, readPaging } from '../common/paging';
import { SHOWN, assertLive } from '../content/content.service';
import { customerFor } from '../customers/link';
import { DbService } from '../db/db.service';
import { GatewaysService, openPayment } from '../payments/gateways.service';
import { sepayQrUrl } from '../payments/sepay';
import { confirmable } from '../payments/zalo-checkout';
import { ZaloCheckoutService } from '../payments/zalo-checkout.service';
import { returnStock, takeStock } from '../stock/stock';
import { ORDER_OPTIONS } from '../tokens';
import { overCustomerLimit, redeemVoucher, releaseVoucher } from '../vouchers/rule';
import { newOrderCode, transferContent } from './code';
import { priceOrder, quoteView, type PricedOrder } from './pricing';

export interface OrderOptions {
  /** Số lần gửi đơn tối đa từ một địa chỉ IP trong một cửa sổ (đếm trong bộ nhớ tiến trình). */
  perIp: number;
  ipWindowSeconds: number;
  /** Số đơn mới tối đa một số điện thoại đặt cho một shop trong 1 giờ (đếm trong DB). */
  perPhonePerHour: number;
  /** Số lần gõ mã giảm giá sai từ một IP ở một shop trong cùng cửa sổ; quá mức thì chỉ còn dùng được mã công khai. */
  wrongCodesPerIp: number;
}

const tooMany = () => new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_ORDERS', 'Bạn đặt quá nhiều đơn trong thời gian ngắn. Vui lòng thử lại sau.');

const issuesOf = (e: ZodError) => e.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message }));

const ORDER_SELECT = `
  SELECT o.id, o.code, o.status, o.subtotal, o.discount, o.shipping_fee, o.total, o.voucher_code, o.fulfillment, o.pickup_branch, o.payment_method, o.paid_amount, o.created_at, o.customer_name, o.customer_phone, o.customer_address, o.note,
         (SELECT json_agg(json_build_object('productId', i.product_id, 'name', i.name, 'variant', i.variant, 'unit', i.unit, 'price', i.price, 'quantity', i.quantity) ORDER BY i.position)
          FROM order_items i WHERE i.order_id = o.id) AS items,
         EXISTS (SELECT 1 FROM zalo_checkouts z WHERE z.order_id = o.id AND z.confirmed_at IS NULL) AS zalo_unconfirmed,
         p.bank_code, COALESCE(p.va_number, p.account_number) AS account_number, p.account_name,
         (SELECT json_build_object('id', a.id, 'amount', a.amount, 'by', u.name, 'at', a.created_at)
          FROM payment_actions a JOIN users u ON u.id = a.created_by WHERE a.order_id = o.id AND a.kind = 'RECEIVE' AND a.undone_at IS NULL) AS received
  FROM orders o LEFT JOIN payment_accounts p ON p.merchant_id = o.merchant_id`;

function paymentStatus(total: number, paid: number): PaymentStatus {
  if (total > 0 && paid >= total) return 'paid';
  return paid > 0 ? 'partial' : 'unpaid';
}

/** Đơn chọn trả qua cổng, còn thiếu tiền mà khách đang mở trong Zalo: ở đó không đưa mã của cổng (ADR-009). */
const gatewayBlocked = (r: any, channel: Channel) =>
  channel === 'zalo' && isGateway(r.payment_method) && r.status !== 'cancelled' && r.status !== 'done' && Number(r.total) > Number(r.paid_amount);

/**
 * Hướng dẫn chuyển khoản cho đơn còn thiếu tiền, theo tài khoản shop đang cài.
 * `instead`: đơn chọn cách khác nhưng cách đó đang không dùng được; tiền về vẫn khớp theo mã đơn.
 */
function transfer(r: any, instead: boolean): TransferInfo | undefined {
  const amount = Number(r.total) - Number(r.paid_amount);
  if ((r.payment_method !== 'bank' && !instead) || r.status === 'cancelled' || amount <= 0 || !r.account_number) return undefined;
  const content = transferContent(r.code, r.bank_code);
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
    subtotal: Number(r.subtotal),
    discount: Number(r.discount),
    ...(r.shipping_fee !== null ? { shippingFee: Number(r.shipping_fee) } : {}),
    total: Number(r.total),
    ...(r.voucher_code ? { voucherCode: r.voucher_code } : {}),
    fulfillment: r.fulfillment,
    ...(r.pickup_branch ? { pickupBranch: { name: r.pickup_branch.name, address: r.pickup_branch.address } } : {}),
    createdAt: new Date(r.created_at).toISOString(),
    items: (r.items as any[]).map(({ unit, variant, ...i }) => ({ ...i, ...(variant ? { variant } : {}), ...(unit ? { unit } : {}) })),
    paymentMethod: r.payment_method,
    paymentStatus: paymentStatus(Number(r.total), Number(r.paid_amount)),
    paidAmount: Number(r.paid_amount),
    ...(r.zalo_unconfirmed && confirmable(r) ? { zaloUnconfirmed: true } : {}),
  };
}

function manageView(r: any): ManageOrder {
  return {
    id: r.id,
    ...receipt(r),
    customer: { name: r.customer_name, phone: r.customer_phone, ...(r.customer_address ? { address: r.customer_address } : {}) },
    ...(r.note ? { note: r.note } : {}),
    ...(r.received ? { received: { ...r.received, at: new Date(r.received.at).toISOString() } } : {}),
  };
}

/** Chi nhánh khách tới lấy, phải đang hiện. Cửa hàng chưa có chi nhánh nào thì để trống, shop báo địa chỉ khi gọi. */
async function pickupBranch(c: PoolClient, branchId: string | undefined): Promise<PickupBranch | null> {
  const { rows } = await c.query(`SELECT i.id, i.title, i.data FROM content_items i WHERE i.kind = 'branch' AND ${SHOWN}`);
  if (!rows.length && !branchId) return null;
  const b = rows.find((r) => r.id === branchId);
  if (!b) throw new ApiError(HttpStatus.CONFLICT, 'BRANCH_UNAVAILABLE', 'Chọn lại chi nhánh bạn sẽ tới lấy rồi đặt lại.');
  return { name: b.title, address: b.data.address };
}

/** Shop chỉ nhận liên hệ thì không nhận đơn mới, kể cả từ Mini App bản cũ hay màn đang mở sẵn (S508). */
async function assertOrdering(c: PoolClient) {
  const r = await c.query("SELECT 1 FROM shop_profiles WHERE data->'contactOnly' = 'true'::jsonb");
  if (r.rowCount) throw new ApiError(HttpStatus.CONFLICT, 'CONTACT_ONLY', 'Cửa hàng không nhận đặt hàng trên ứng dụng. Nhắn hoặc gọi cửa hàng để được tư vấn.');
}

/** Đơn theo mã, cho lời đáp của các thao tác tiền. */
export async function manageOrder(c: PoolClient, id: string): Promise<ManageOrder> {
  return manageView((await c.query(`${ORDER_SELECT} WHERE o.id = $1`, [id])).rows[0]);
}

/** Đơn mới nhất của một khách, cho trang chi tiết khách hàng. */
export async function ordersOfCustomer(c: PoolClient, customerId: string, limit: number): Promise<ManageOrder[]> {
  const r = await c.query(`${ORDER_SELECT} WHERE o.customer_id = $1 ORDER BY o.id DESC LIMIT $2`, [customerId, limit]);
  return r.rows.map(manageView);
}

@Injectable()
export class OrdersService {
  private readonly limiter: IpLimiter;
  private readonly wrongCodes: IpLimiter;

  constructor(
    private readonly db: DbService,
    private readonly gateways: GatewaysService,
    private readonly checkout: ZaloCheckoutService,
    @Inject(ORDER_OPTIONS) private readonly opts: OrderOptions,
  ) {
    this.limiter = new IpLimiter(opts.perIp, opts.ipWindowSeconds, tooMany);
    this.wrongCodes = new IpLimiter(opts.wrongCodesPerIp, opts.ipWindowSeconds, tooMany);
  }

  /** `priceOrder` có đếm lần đoán mã: người dò mã ẩn bị chặn mà khách dùng mã công khai không sao. */
  private async price(c: PoolClient, key: string, input: Pick<OrderInput, 'items' | 'fulfillment' | 'voucherCode'>, hold = false): Promise<PricedOrder> {
    const { voucherCode, ...rest } = input;
    const priced: PricedOrder = await priceOrder(c, { ...rest, ...(voucherCode ? { voucher: { code: voucherCode, listedOnly: this.wrongCodes.isFull(key) } } : {}) }, { hold });
    if (priced.voucherGuess) this.wrongCodes.count(key);
    return priced;
  }

  private async byRef(c: PoolClient, clientRef: string, channel: Channel): Promise<OrderReceipt | undefined> {
    const r = await c.query(`${ORDER_SELECT} WHERE o.client_ref = $1`, [clientRef]);
    const row = r.rows[0];
    return row ? this.receiptForChannel(c, row, channel) : undefined;
  }

  private async receiptForChannel(c: PoolClient, row: any, channel: Channel): Promise<OrderReceipt> {
    const blocked = gatewayBlocked(row, channel);
    const info = transfer(row, blocked);
    const open = blocked ? undefined : await openPayment(c, row, this.gateways.now());
    const { zaloUnconfirmed, ...shown } = receipt(row);
    // Ngoài Zalo hoặc máy chủ đang tắt Checkout thì khách không có cách nào xác nhận.
    const confirm = zaloUnconfirmed && channel === 'zalo' && (await this.checkout.app(c));
    return { ...shown, ...(confirm ? { zaloUnconfirmed: true } : {}), ...(blocked ? { gatewayBlocked: true } : {}), ...(info ? { transfer: info } : {}), ...(open ? { gatewayPayment: open } : {}) };
  }

  /** Tính tiền giỏ hàng cho khách xem trước khi đặt, cùng hàm với `place`. */
  async quote(merchantId: string, ip: string, body: unknown): Promise<OrderQuote> {
    const parsed = QuoteInput.safeParse(body);
    if (!parsed.success) throw badRequest('Giỏ hàng chưa đúng', issuesOf(parsed.error));
    return this.db.withMerchant(merchantId, async (c) => {
      await assertLive(c, merchantId);
      await assertOrdering(c);
      return quoteView(await this.price(c, `${merchantId}:${ip}`, parsed.data), parsed.data.fulfillment);
    });
  }

  place(merchantId: string, ip: string, body: unknown, channel: Channel): Promise<OrderReceipt> {
    this.limiter.hit(ip);
    const parsed = OrderInput.safeParse(body);
    if (!parsed.success) {
      throw badRequest('Thông tin đặt hàng chưa đúng', issuesOf(parsed.error));
    }
    const order = parsed.data;
    return this.db.withMerchant(merchantId, async (c) => {
      await assertLive(c, merchantId);
      // Khóa theo mã thiết bị và theo số điện thoại: gửi song song không tạo trùng đơn, không vượt hạn mức.
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`order:${merchantId}:${order.customer.phone}`]);
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`order-ref:${merchantId}:${order.clientRef}`]);
      const existing = await this.byRef(c, order.clientRef, channel);
      if (existing) return existing;
      await assertOrdering(c);

      const recent = await c.query("SELECT count(*)::int AS n FROM orders WHERE customer_phone = $1 AND created_at > now() - interval '1 hour'", [
        order.customer.phone,
      ]);
      if (recent.rows[0].n >= this.opts.perPhonePerHour) throw tooMany();

      // Mini App bản cũ không gửi cách nhận: coi là giao tận nơi.
      const wanted = order.fulfillment ?? 'delivery';
      const { lines, fulfillment, ...money } = await this.price(c, `${merchantId}:${ip}`, { items: order.items, fulfillment: wanted, voucherCode: order.voucherCode }, true);
      if (fulfillment !== wanted) {
        throw new ApiError(
          HttpStatus.CONFLICT,
          'FULFILLMENT_UNAVAILABLE',
          wanted === 'pickup'
            ? 'Cửa hàng không còn nhận khách tới lấy. Kiểm tra địa chỉ giao và tổng tiền rồi đặt lại.'
            : `Cửa hàng không giao tận nơi, chỉ nhận khách tới lấy. ${order.fulfillment ? 'Xem lại nơi lấy hàng rồi đặt lại.' : 'Đóng rồi mở lại ứng dụng để đặt.'}`,
        );
      }
      const overLimit = money.voucher && (await overCustomerLimit(c, money.voucher, order.customer.phone));
      const voucherError = money.voucherError ?? overLimit;
      if (voucherError) {
        const { total } = money.voucherError ? money : await priceOrder(c, { items: order.items, fulfillment });
        throw new ApiError(HttpStatus.CONFLICT, 'VOUCHER_INVALID', `${voucherError} Tổng mới ${total.toLocaleString('vi-VN')}đ, xem lại rồi đặt.`,
          // Mini App nhớ mã này trên máy để lần sau không xếp vào "Dùng được".
          overLimit ? [{ path: ['voucherCode'], message: 'CUSTOMER_LIMIT' }] : undefined);
      }
      // Bản cũ chỉ hiện tiền hàng nên không biết phí giao: nhận đúng số khách thấy, phí để "chưa tính" cho cửa hàng báo như trước.
      const unseenFee = order.fulfillment === undefined && !!money.shippingFee;
      const shippingFee = unseenFee ? null : money.shippingFee;
      const total = unseenFee ? money.total - money.shippingFee! : money.total;
      if (total !== order.expectedTotal) {
        throw new ApiError(HttpStatus.CONFLICT, 'PRICE_CHANGED', 'Giá vừa thay đổi. Kiểm tra lại tổng tiền rồi đặt lại.');
      }
      const branch = fulfillment === 'pickup' ? await pickupBranch(c, order.branchId) : null;
      if (order.paymentMethod === 'bank') {
        // FOR SHARE: shop đổi tài khoản phải chờ đơn này xong, nên tài khoản khách vừa thấy luôn còn nhận được tiền.
        const ready = total > 0 && !this.checkout.hidesBank(channel) && (await c.query('SELECT 1 FROM payment_accounts FOR SHARE')).rowCount;
        if (!ready) {
          throw new ApiError(HttpStatus.CONFLICT, 'PAYMENT_UNAVAILABLE', 'Cửa hàng chưa nhận chuyển khoản cho đơn này. Chọn trả tiền khi nhận hàng rồi đặt lại.');
        }
      }
      if (isGateway(order.paymentMethod) && channel === 'zalo') {
        throw new ApiError(HttpStatus.CONFLICT, 'PAYMENT_UNAVAILABLE', `Trong Zalo chưa trả được bằng ${GATEWAY_LABELS[order.paymentMethod]}. Chọn cách trả tiền khác rồi đặt lại.`);
      }
      if (isGateway(order.paymentMethod) && !(total > 0 && (await this.gateways.ready(c, order.paymentMethod)))) {
        throw new ApiError(HttpStatus.CONFLICT, 'PAYMENT_UNAVAILABLE', `Cửa hàng không nhận ${GATEWAY_LABELS[order.paymentMethod]} cho đơn này. Chọn cách trả tiền khác rồi đặt lại.`);
      }

      const customerId = await customerFor(c, merchantId, order.customer);
      const id = uuidv7();
      // clock_timestamp, không dùng now(): now() là lúc mở transaction, có thể trước khi shop đổi tài khoản mà đơn phải chờ khóa.
      await c.query(
        `INSERT INTO orders (id, merchant_id, code, client_ref, customer_name, customer_phone, customer_address, note, subtotal, discount, shipping_fee, total, fulfillment, pickup_branch, payment_method, customer_id, voucher_code, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, clock_timestamp())`,
        [
          id, merchantId, newOrderCode(), order.clientRef, order.customer.name, order.customer.phone, fulfillment === 'delivery' ? order.customer.address : null, order.note || null,
          money.subtotal, money.discount, shippingFee, total, fulfillment, branch && JSON.stringify(branch), order.paymentMethod, customerId, money.voucher?.code ?? null,
        ],
      );
      for (const [n, l] of lines.entries()) {
        await c.query(
          'INSERT INTO order_items (order_id, merchant_id, position, product_id, variant_id, variant, name, unit, price, quantity, stock_level_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)',
          [id, merchantId, n, l.productId, l.variantId, l.variant, l.name, l.unit, l.price, l.quantity, l.stockLevelId],
        );
      }
      await takeStock(c, id);
      if (money.voucher) await redeemVoucher(c, merchantId, { orderId: id, customerId, voucher: money.voucher });
      if (channel === 'zalo' && order.paymentMethod === 'cod' && total > 0) await this.checkout.require(c, merchantId, id);
      await enqueueAlert(c, merchantId, 'order_new', id);
      return (await this.byRef(c, order.clientRef, channel))!;
    });
  }

  /** Thiết bị đã đặt xem lại đơn bằng mã ngẫu nhiên của chính nó. */
  receiptByRef(merchantId: string, clientRef: string, channel: Channel): Promise<OrderReceipt> {
    return this.db.withMerchant(merchantId, async (c) => {
      // Khi tạm ngưng, chỉ thiết bị còn mã đơn COD thuộc Zalo Checkout mới mở được biên nhận.
      const { rows } = await c.query(
        `${ORDER_SELECT}
         JOIN merchants m ON m.id = o.merchant_id
         JOIN apps a ON a.merchant_id = m.id AND a.kind = 'miniapp'
         WHERE o.client_ref = $1 AND m.id = $2 AND a.published_release_id IS NOT NULL
           AND (m.status = 'active' OR (
             m.status = 'suspended' AND $3::boolean AND o.payment_method = 'cod'
             AND EXISTS (SELECT 1 FROM zalo_checkouts z WHERE z.order_id = o.id)
           ))`,
        [clientRef, merchantId, channel === 'zalo'],
      );
      const row = rows[0];
      if (!row) throw notFound('Không tìm thấy đơn hàng');
      return this.receiptForChannel(c, row, channel);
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
      const r = await c.query('SELECT status, fulfillment FROM orders WHERE id = $1 FOR UPDATE', [id]);
      if (!r.rows[0]) throw notFound('Không tìm thấy đơn hàng');
      const from = r.rows[0].status as OrderStatus;
      if (!nextStatuses({ status: from, fulfillment: r.rows[0].fulfillment }).includes(next.data)) {
        const skipped = r.rows[0].fulfillment === 'pickup' && next.data === 'shipping';
        throw new ApiError(
          HttpStatus.CONFLICT,
          'INVALID_TRANSITION',
          skipped
            ? 'Đơn này khách tới lấy nên không có bước giao hàng. Khách lấy xong thì bấm Hoàn thành.'
            : `Đơn đang ở trạng thái "${ORDER_STATUS_LABELS[from]}", không chuyển được sang "${ORDER_STATUS_LABELS[next.data]}". Tải lại để xem trạng thái mới nhất.`,
        );
      }
      await c.query('UPDATE orders SET status = $2, updated_at = now() WHERE id = $1', [id, next.data]);
      if (next.data === 'cancelled') {
        await returnStock(c, id);
        await releaseVoucher(c, id);
      }
      return manageOrder(c, id);
    });
  }
}
