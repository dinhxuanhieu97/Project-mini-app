import { HttpStatus, Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import type { ZaloCheckoutTicket } from '@saas/schema';
import type { PoolClient } from 'pg';
import type { AlertOptions } from '../alerts/alerts.service';
import { SecretBox } from '../alerts/secret-box';
import type { Channel } from '../common/channel';
import { ApiError, badRequest, notFound } from '../common/errors';
import { IpLimiter } from '../common/ip-limiter';
import { tooManyRequests } from '../common/rate-limits';
import { DbService } from '../db/db.service';
import { ALERT_OPTIONS, GATEWAY_OPTIONS } from '../tokens';
import type { GatewayOptions } from './gateways.service';
import { ZaloOrderId, callbackSigned, codTicket, confirmable, getZaloOrder, readNotify, reportCod, type CheckoutApp, type ZaloOrder } from './zalo-checkout';

const KEY_CACHE_MS = 60_000;
const BATCH = 20;
/** Giờ thử lại gấp đôi sau mỗi lần, tối đa 6 giờ: 12 lần là khoảng một ngày. */
const MAX_REPORT_TRIES = 12;
const retryAfterMs = (tries: number) => Math.min(60_000 * 2 ** tries, 6 * 3600_000);

const unavailable = () => new ApiError(HttpStatus.CONFLICT, 'PAYMENT_UNAVAILABLE', 'Đơn này không cần xác nhận trong Zalo. Cửa hàng sẽ gọi cho bạn.');

/**
 * Khách xác nhận đơn trả khi nhận trên màn của Zalo (ADR-009, S434).
 * Không tin nào ở đây được cộng tiền vào đơn, và Zalo lỗi thì đơn vẫn chạy bình thường.
 */
@Injectable()
export class ZaloCheckoutService implements OnApplicationBootstrap {
  private readonly log = new Logger(ZaloCheckoutService.name);
  private readonly box: SecretBox;
  private readonly limiter: IpLimiter;
  private cached?: { until: number; app: CheckoutApp | null };
  private quietUntil = 0;

  constructor(
    private readonly db: DbService,
    @Inject(GATEWAY_OPTIONS) private readonly opts: GatewayOptions,
    @Inject(ALERT_OPTIONS) alerts: AlertOptions,
  ) {
    this.box = new SecretBox(alerts.secretKey, 'zalo-checkout-v1');
    this.limiter = new IpLimiter(opts.perIp, 600, tooManyRequests);
  }

  private now = () => this.opts.now?.() ?? new Date();
  private get fetch(): typeof fetch {
    return this.opts.fetch ?? fetch;
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.opts.zaloCheckout && !(await this.app())) this.log.error('ZALO_CHECKOUT_ENV đang bật nhưng chưa có khóa Checkout dùng được: chạy như đang tắt. Nhập khóa bằng lệnh zalo-checkout-key.');
  }

  /**
   * App chung và khóa của nó; `null` khi máy chủ tắt Checkout hoặc chưa có khóa.
   * Đang ở trong transaction thì truyền `c`, để không xin thêm kết nối thứ hai.
   */
  async app(c?: PoolClient): Promise<CheckoutApp | null> {
    if (!this.opts.zaloCheckout) return null;
    if (this.cached && this.cached.until > Date.now()) return this.cached.app;
    const r = (await (c ?? this.db.pool).query('SELECT mini_app_id, zalo_app_id, checkout_key_enc FROM zalo_apps WHERE merchant_id IS NULL')).rows[0];
    let app: CheckoutApp | null = null;
    if (r?.checkout_key_enc) {
      try {
        app = { miniAppId: r.mini_app_id, zaloAppId: r.zalo_app_id, key: this.box.open(r.checkout_key_enc) };
      } catch {
        this.log.error('Không mở được khóa Zalo Checkout. Kiểm tra SECRET_KEY rồi nhập lại khóa.');
      }
    }
    this.cached = { until: Date.now() + KEY_CACHE_MS, app };
    return app;
  }

  /** Trong Zalo mà chuyển khoản chưa đi qua Checkout SDK thì không được mời khi đã phát hành thật (ADR-009). */
  hidesBank(channel: Channel): boolean {
    return channel === 'zalo' && this.opts.zaloCheckout === 'production';
  }

  /** Đơn vừa đặt cần khách xác nhận trong Zalo. Gọi trong transaction đặt đơn. */
  async require(c: PoolClient, merchantId: string, orderId: string): Promise<void> {
    const app = await this.app(c);
    if (app) await c.query('INSERT INTO zalo_checkouts (order_id, merchant_id, mini_app_id, next_report_at) VALUES ($1, $2, $3, $4)', [orderId, merchantId, app.miniAppId, this.now()]);
  }

  /** Đơn đang chờ khách xác nhận, tìm theo mã của thiết bị đã đặt. */
  private async waiting(c: PoolClient, merchantId: string, clientRef: string) {
    // Tạm ngưng vẫn cho xác nhận đơn đã đặt khi Mini App còn bản xuất bản.
    const o = (
      await c.query(
        `SELECT o.id, o.code, o.status, o.total, o.paid_amount, z.order_id IS NOT NULL AS asked, z.confirmed_at
         FROM orders o JOIN merchants m ON m.id = o.merchant_id
         JOIN apps a ON a.merchant_id = m.id AND a.kind = 'miniapp'
         LEFT JOIN zalo_checkouts z ON z.order_id = o.id
         WHERE o.client_ref = $1 AND m.id = $2 AND m.status IN ('active', 'suspended')
           AND a.published_release_id IS NOT NULL`,
        [clientRef, merchantId],
      )
    ).rows[0];
    if (!o) throw notFound('Không tìm thấy đơn hàng');
    if (!o.asked) throw unavailable();
    return o;
  }

  /** Tham số mở màn xác nhận của Zalo. Số tiền lấy từ đơn đã lưu. */
  ticket(merchantId: string, clientRef: string, channel: Channel): Promise<ZaloCheckoutTicket> {
    return this.db.withMerchant(merchantId, async (c) => {
      const o = await this.waiting(c, merchantId, clientRef);
      const app = await this.app(c);
      if (!app || channel !== 'zalo') throw unavailable();
      if (o.confirmed_at || !confirmable(o)) {
        throw new ApiError(HttpStatus.CONFLICT, 'ORDER_CLOSED', 'Đơn này không cần xác nhận nữa.');
      }
      return codTicket(app, this.opts.zaloCheckout!, { id: o.id, merchantId, code: o.code, total: Number(o.total) });
    });
  }

  /** Mini App báo mã đơn Zalo vừa tạo. Hỏi lại Zalo trước khi ghi; việc này chưa phải là khách đã xác nhận. */
  async opened(merchantId: string, ip: string, clientRef: string, body: unknown): Promise<void> {
    const id = ZaloOrderId.safeParse((body as { orderId?: unknown } | null)?.orderId);
    if (!id.success) throw badRequest('Mã đơn Zalo không hợp lệ');
    this.limiter.hit(ip);
    const order = await this.db.withMerchant(merchantId, (c) => this.waiting(c, merchantId, clientRef));
    const app = await this.app();
    if (!app) throw unavailable();
    if (order.confirmed_at) return;
    const found = await getZaloOrder(app, id.data, this.fetch);
    if (!found) throw new ApiError(HttpStatus.BAD_GATEWAY, 'GATEWAY_ERROR', 'Chưa kiểm tra được đơn với Zalo.');
    if (!found.ref) this.log.warn('Zalo không trả lại extradata của đơn: chỉ khớp được đơn nhờ Mini App báo mã');
    if (found.ref && (found.ref.orderId !== order.id || found.ref.merchantId !== merchantId)) throw badRequest('Mã đơn Zalo không hợp lệ');
    if (!(await this.bind(app, merchantId, order.id, id.data, found))) throw badRequest('Mã đơn Zalo không hợp lệ');
  }

  /** Gắn mã đơn Zalo vào đơn của mình khi số tiền khớp, rồi khớp luôn lời báo tới trước (nếu có). */
  private async bind(app: CheckoutApp, merchantId: string, orderId: string, zaloOrderId: string, found: ZaloOrder): Promise<boolean> {
    try {
      const bound = await this.db.withMerchant(merchantId, (c) =>
        c.query(
          `UPDATE zalo_checkouts z SET zalo_order_id = $2 FROM orders o
           WHERE z.order_id = $1 AND o.id = z.order_id AND z.mini_app_id = $3 AND o.total = $4 AND (z.confirmed_at IS NULL OR z.zalo_order_id = $2)`,
          [orderId, zaloOrderId, app.miniAppId, found.amount],
        ),
      );
      if (!bound.rowCount) return false;
    } catch (e) {
      // Mã này đã thuộc đơn khác.
      if ((e as { code?: string }).code === '23505') return false;
      throw e;
    }
    // Sau khi commit: lời báo tới cùng lúc sẽ thấy mã vừa ghi, hoặc bước này thấy lời báo.
    await this.db.pool.query('SELECT match_zalo_notice($1, $2)', [app.miniAppId, zaloOrderId]);
    return true;
  }

  /** Zalo báo khách đã xác nhận. Trả 1 thì khách mới đi tiếp được, nên chỉ cất lại; khớp đơn sau. */
  async notify(body: unknown): Promise<{ returnCode: number; returnMessage: string }> {
    try {
      const app = await this.app();
      const n = app && readNotify(app, body);
      if (!n) return this.refuse('notify');
      if (n.appId !== app.miniAppId) this.log.warn('Zalo gửi notify kèm Zalo App ID thay vì Mini App ID');
      await this.db.pool.query('SELECT record_zalo_notice($1, $2, $3)', [app.miniAppId, n.zaloOrderId, this.now()]);
      return { returnCode: 1, returnMessage: 'success' };
    } catch (e) {
      this.log.error('Nhận notify của Zalo lỗi', e instanceof Error ? e.stack : String(e));
      return { returnCode: 0, returnMessage: 'try again' };
    }
  }

  /** Zalo có thể gọi địa chỉ này sau khi mình báo kết quả. Không có tiền nào đi qua Checkout nên chỉ trả lời đã nhận. */
  async callback(body: unknown): Promise<{ returnCode: number; returnMessage: string }> {
    const app = await this.app();
    return app && callbackSigned(app, body) ? { returnCode: 1, returnMessage: 'success' } : this.refuse('callback');
  }

  private refuse(what: string) {
    // Ai cũng gọi được địa chỉ này: ghi nhật ký tối đa một dòng mỗi phút.
    if (Date.now() > this.quietUntil) {
      this.quietUntil = Date.now() + 60_000;
      this.log.warn(`Từ chối ${what} của Zalo Checkout: đang tắt, sai chữ ký hoặc sai dạng`);
    }
    return { returnCode: -1, returnMessage: 'mac not equal' };
  }

  /** Việc nền: khớp lời báo chưa rõ của đơn nào, rồi báo lại Zalo các đơn đã có kết quả. */
  async run(): Promise<void> {
    const app = await this.app();
    if (!app) return;
    await this.matchNotices(app);
    await this.report(app);
  }

  private async matchNotices(app: CheckoutApp): Promise<void> {
    const { rows } = await this.db.pool.query<{ id: string }>('SELECT claim_zalo_notices($1, $2, $3) AS id', [app.miniAppId, this.now(), BATCH]);
    await this.each(rows, async ({ id }) => {
      if ((await this.db.pool.query('SELECT match_zalo_notice($1, $2) AS ok', [app.miniAppId, id])).rows[0].ok) return;
      const found = await getZaloOrder(app, id, this.fetch);
      if (found?.ref) await this.bind(app, found.ref.merchantId, found.ref.orderId, id, found);
    });
  }

  private async report(app: CheckoutApp): Promise<void> {
    const now = this.now();
    const shops = (await this.db.pool.query<{ id: string }>('SELECT due_zalo_report_merchants($1, $2, 50) AS id', [now, MAX_REPORT_TRIES])).rows;
    for (const { id: merchantId } of shops) {
      // Dời giờ thử trước khi gọi ra ngoài: hai tiến trình không báo trùng.
      const due = await this.db.withMerchant(merchantId, async (c) => {
        const { rows } = await c.query(
          `SELECT z.order_id, z.zalo_order_id, z.report_tries, zalo_order_result(o.status, o.total, o.paid_amount) AS result
           FROM zalo_checkouts z JOIN orders o ON o.id = z.order_id
           WHERE z.confirmed_at IS NOT NULL AND z.reported_code IS NULL AND z.report_tries < $2 AND z.next_report_at <= $1 AND z.mini_app_id = $3
             AND zalo_order_result(o.status, o.total, o.paid_amount) IS NOT NULL
           ORDER BY z.next_report_at LIMIT ${BATCH} FOR UPDATE OF z SKIP LOCKED`,
          [now, MAX_REPORT_TRIES, app.miniAppId],
        );
        for (const r of rows) {
          await c.query('UPDATE zalo_checkouts SET report_tries = report_tries + 1, next_report_at = $2 WHERE order_id = $1', [r.order_id, new Date(now.getTime() + retryAfterMs(r.report_tries))]);
        }
        return rows;
      });
      await this.each(due, async (r) => {
        const sent = await reportCod(app, r.zalo_order_id, r.result, this.fetch);
        if (sent.ok) await this.db.withMerchant(merchantId, (c) => c.query('UPDATE zalo_checkouts SET reported_code = $2 WHERE order_id = $1', [r.order_id, r.result]));
        else if (r.report_tries + 1 >= MAX_REPORT_TRIES) this.log.warn(`Báo kết quả đơn ${r.order_id} cho Zalo không được sau ${MAX_REPORT_TRIES} lần: ${String(sent.error)}`);
      });
    }
  }

  /** Một việc lỗi không chặn các việc còn lại. */
  private async each<T>(items: T[], work: (item: T) => Promise<void>): Promise<void> {
    for (const r of await Promise.allSettled(items.map(work))) if (r.status === 'rejected') this.log.error('Việc nền Zalo Checkout lỗi', r.reason instanceof Error ? r.reason.stack : String(r.reason));
  }
}
