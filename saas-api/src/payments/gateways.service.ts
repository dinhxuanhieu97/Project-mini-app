import { requireFeature, shopFeatures } from '../common/features';
import { HttpStatus, Inject, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { GATEWAY_LABELS, GATEWAY_PROVIDERS, MoMoInput, ZaloPayInput, isGateway, type GatewayList, type GatewayPayment, type GatewayProvider, type GatewayView, type PaymentMethod } from '@saas/schema';
import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import type { ZodError } from 'zod';
import type { AlertOptions } from '../alerts/alerts.service';
import { SecretBox } from '../alerts/secret-box';
import { AuthService } from '../auth/auth.service';
import type { Channel } from '../common/channel';
import { ApiError, badRequest, notFound } from '../common/errors';
import { IpLimiter } from '../common/ip-limiter';
import { tooManyRequests } from '../common/rate-limits';
import { assertLive } from '../content/content.service';
import type { MediaOptions } from '../content/media.service';
import { DbService } from '../db/db.service';
import { ALERT_OPTIONS, GATEWAY_OPTIONS, MEDIA_OPTIONS } from '../tokens';
import { alertReview } from './review';
import { applyPayment } from './apply';
import type { Callback, GatewayAdapter, GatewayKeys, PaidNotice } from './gateway-adapter';
import { MOMO_URLS, MoMoAdapter, readIpn, type MoMoEnv } from './momo';
import type { ZaloCheckoutEnv } from './zalo-checkout';
import { ZALOPAY_URLS, ZaloPayAdapter, readZaloPayCallback, type ZaloPayEnv } from './zalopay';

export interface GatewayOptions {
  /** Môi trường từng cổng do người vận hành đặt cho cả máy chủ; `null` = chưa mở cho shop. */
  zalopay: ZaloPayEnv | null;
  momo: MoMoEnv | null;
  /** Xác nhận đơn qua Zalo Checkout SDK của app chung (ADR-009). */
  zaloCheckout: ZaloCheckoutEnv | null;
  /** Chu kỳ tác vụ hỏi lại các khoản đang chờ; dưới 1000 là tắt. */
  intervalMs: number;
  serverIps?: string[];
  sepayIntervalMs?: number;
  /** Số lần tạo mã tối đa từ một IP trong 10 phút. */
  perIp: number;
  fetch?: typeof fetch;
  now?: () => Date;
}

const EXPIRES_SECONDS = 15 * 60;
/** Mã sắp hết hạn thì tạo mã mới, để khách còn đủ giờ trả. */
const MIN_LEFT_MS = 2 * 60_000;
const CHECK_EVERY_MS = 60_000;
/** Lần hỏi cuối chờ thêm một chút sau giờ hết hạn, cho khoản trả sát giờ. */
const LAST_CHECK_AFTER_MS = 60_000;
/** Cổng không trả lời rõ sau giờ hết hạn: hỏi thưa hơn, tối đa một ngày. */
const RETRY_LATE_MS = 5 * 60_000;
const GIVE_UP_MS = 24 * 3600_000;
/** Yêu cầu song song: lời gọi tạo mã chạy quá thời gian chờ của cổng thêm mức này thì coi như đã hỏng. */
const CREATING_GRACE_MS = 5_000;
const PER_ORDER_PER_HOUR = 12;
const BATCH = 20;

const unavailable = () => new ApiError(HttpStatus.CONFLICT, 'PAYMENT_UNAVAILABLE', 'Cửa hàng đang tạm ngưng nhận tiền qua cổng này. Cửa hàng sẽ gọi bạn để thống nhất cách trả tiền.');

const ACTIVE = 'SELECT id, public_id, secrets_enc, created_at, rejected_at, callback_rejected_at, provider FROM payment_gateways WHERE retired_at IS NULL';

/** Khách có trả qua cổng này được không. Giữ khóa đọc để shop ngừng nhận phải chờ đơn đang đặt xong. */
export const gatewayReady = async (c: PoolClient, provider: GatewayProvider): Promise<boolean> =>
  !!(await c.query(`${ACTIVE} AND provider = $1 FOR SHARE`, [provider])).rowCount;

/** Mã còn hạn của đơn, để hiện lại khi khách mở lại màn đơn hàng. */
export async function openPayment(c: PoolClient, order: { id: string; payment_method: PaymentMethod; status: string; total: string; paid_amount: string }, now: Date): Promise<GatewayPayment | undefined> {
  const amount = Number(order.total) - Number(order.paid_amount);
  if (!isGateway(order.payment_method) || order.status === 'cancelled' || order.status === 'done' || amount <= 0) return undefined;
  const r = await c.query(
    `SELECT i.qr_content, i.expires_at FROM payment_intents i JOIN payment_gateways g ON g.id = i.gateway_id
     WHERE i.order_id = $1 AND i.status = 'pending' AND i.qr_content IS NOT NULL AND i.expires_at > $2 AND i.amount = $3 AND g.retired_at IS NULL AND g.provider = $4
     ORDER BY i.id DESC LIMIT 1`,
    [order.id, now, amount, order.payment_method],
  );
  const i = r.rows[0];
  return i && view(order.payment_method, amount, i.qr_content, new Date(i.expires_at), now);
}

const view = (provider: GatewayProvider, amount: number, qrContent: string, expiresAt: Date, now: Date): GatewayPayment => ({
  provider,
  amount,
  qrContent,
  expiresAt: expiresAt.toISOString(),
  expiresIn: Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000)),
});

const gatewayView = (r: any): GatewayView => ({ provider: r.provider, publicId: r.public_id, connectedAt: new Date(r.created_at).toISOString(), rejected: !!r.rejected_at, callbackRejected: !!r.callback_rejected_at });

interface DueIntent {
  id: string;
  provider: GatewayProvider;
  providerRef: string;
  expiresAt: Date;
  keys: GatewayKeys | null;
}

/** Tách thông tin shop nhập thành mã công khai, khóa bí mật và mật khẩu xác nhận. */
const INPUTS: Record<GatewayProvider, (body: unknown) => { ok: true; keys: GatewayKeys; password: string } | { ok: false; error: ZodError }> = {
  zalopay: (body) => {
    const r = ZaloPayInput.safeParse(body);
    if (!r.success) return { ok: false, error: r.error };
    const { password, appId, ...secrets } = r.data;
    return { ok: true, password, keys: { publicId: appId, secrets } };
  },
  momo: (body) => {
    const r = MoMoInput.safeParse(body);
    if (!r.success) return { ok: false, error: r.error };
    const { password, partnerCode, ...secrets } = r.data;
    return { ok: true, password, keys: { publicId: partnerCode, secrets } };
  },
};

/** Cổng thanh toán bằng tài khoản của chính shop (ADR-007). */
@Injectable()
export class GatewaysService {
  private readonly log = new Logger(GatewaysService.name);
  private readonly box: SecretBox;
  /** Chỉ gồm cổng đang mở trên máy chủ. */
  private readonly adapters: Partial<Record<GatewayProvider, GatewayAdapter>>;
  private readonly limiter: IpLimiter;

  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
    @Inject(GATEWAY_OPTIONS) private readonly opts: GatewayOptions,
    @Inject(ALERT_OPTIONS) secrets: AlertOptions,
    @Inject(MEDIA_OPTIONS) private readonly urls: MediaOptions,
  ) {
    this.box = new SecretBox(secrets.secretKey, 'gateway-secret-v1');
    this.adapters = {
      ...(opts.zalopay ? { zalopay: new ZaloPayAdapter(ZALOPAY_URLS[opts.zalopay], opts.fetch) } : {}),
      ...(opts.momo ? { momo: new MoMoAdapter(MOMO_URLS[opts.momo], opts.fetch) } : {}),
    };
    this.limiter = new IpLimiter(opts.perIp, 600, () => tooManyRequests());
  }

  now() {
    return this.opts.now?.() ?? new Date();
  }

  /** Cổng khách chọn được lúc đặt đơn. Trong Zalo thì không có cổng nào: Zalo đòi trả tiền qua Checkout SDK (ADR-009). */
  async offered(c: PoolClient, channel: Channel): Promise<GatewayProvider[]> {
    if (channel === 'zalo') return [];
    const linked = new Set((await c.query(ACTIVE)).rows.map((r) => r.provider));
    if (linked.size && !(await shopFeatures(c)).wallet_gateways) return [];
    return GATEWAY_PROVIDERS.filter((p) => this.adapters[p] && linked.has(p));
  }

  /** Đơn mới có trả được bằng cổng này không. Tính năng tắt thì không: đơn nhận rồi sẽ không tạo được mã trả tiền (S554). */
  async ready(c: PoolClient, provider: GatewayProvider): Promise<boolean> {
    return !!this.adapters[provider] && (await gatewayReady(c, provider)) && (await shopFeatures(c)).wallet_gateways;
  }

  list(merchantId: string): Promise<GatewayList> {
    return this.db.withMerchant(merchantId, async (c) => ({
      available: GATEWAY_PROVIDERS.filter((p) => this.adapters[p]),
      sandbox: GATEWAY_PROVIDERS.filter((p) => this.opts[p] === 'sandbox'),
      gateways: (await c.query(`${ACTIVE} ORDER BY provider`)).rows.map(gatewayView),
    }));
  }

  async connect(merchantId: string, userId: string, provider: GatewayProvider, body: unknown): Promise<GatewayList> {
    const adapter = this.adapters[provider];
    if (!adapter) throw notFound('Cổng thanh toán này chưa mở');
    const parsed = INPUTS[provider](body);
    if (!parsed.ok) {
      throw badRequest(
        'Thông tin kết nối chưa đúng',
        parsed.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })),
      );
    }
    const { keys, password } = parsed;
    await this.auth.confirmPassword(userId, password);
    const checked = await adapter.checkKeys(keys, adapter.newRef('KIEM-TRA', this.now(), randomBytes(5).toString('hex')));
    if (checked === 'unreachable') throw new ApiError(HttpStatus.BAD_GATEWAY, 'GATEWAY_UNREACHABLE', `Chưa kết nối được tới ${GATEWAY_LABELS[provider]} nên chưa lưu. Thử lại sau vài phút.`);
    if (checked === 'rejected') throw new ApiError(HttpStatus.BAD_REQUEST, 'GATEWAY_REJECTED', adapter.rejectedText);
    await this.db.withMerchant(merchantId, async (c) => {
      // Hai lượt lưu cùng lúc: lượt sau thay lượt trước, không vướng ràng buộc một dòng đang dùng.
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`gateway:${merchantId}:${provider}`]);
      await c.query('UPDATE payment_gateways SET retired_at = now() WHERE provider = $1 AND retired_at IS NULL', [provider]);
      await c.query('INSERT INTO payment_gateways (id, merchant_id, provider, public_id, secrets_enc) VALUES ($1, $2, $3, $4, $5)', [
        uuidv7(), merchantId, provider, keys.publicId, this.box.seal(JSON.stringify(keys.secrets)),
      ]);
    });
    return this.list(merchantId);
  }

  /** Ngừng nhận: khách không chọn được nữa; mã đã đưa khách vẫn được ghi nhận khi tiền về. */
  async disconnect(merchantId: string, userId: string, provider: GatewayProvider, body: unknown): Promise<GatewayList> {
    const password = (body as { password?: unknown } | null)?.password;
    if (typeof password !== 'string' || !password) throw badRequest('Nhập mật khẩu đăng nhập');
    await this.auth.confirmPassword(userId, password);
    await this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query('UPDATE payment_gateways SET retired_at = now() WHERE provider = $1 AND retired_at IS NULL', [provider]);
      if (!r.rowCount) throw notFound('Cửa hàng chưa kết nối cổng thanh toán này');
    });
    return this.list(merchantId);
  }

  private keysOf(g: { public_id: string; secrets_enc: string | null }): GatewayKeys | null {
    if (!g.secrets_enc) return null;
    try {
      return { publicId: g.public_id, secrets: JSON.parse(this.box.open(g.secrets_enc)) };
    } catch {
      // Đổi SECRET_KEY thì khóa cũ không mở được: shop phải nối lại.
      this.log.error('Không mở được khóa cổng thanh toán. Kiểm tra SECRET_KEY.');
      return null;
    }
  }

  /**
   * Mã trả tiền cho phần còn thiếu của đơn. Gọi lại khi mã còn hạn thì trả đúng mã đó.
   * Không giữ transaction lúc gọi cổng: cổng chậm không được làm cạn kết nối DB.
   */
  async pay(merchantId: string, ip: string, clientRef: string, channel: Channel): Promise<GatewayPayment> {
    this.limiter.check(ip);
    const plan = await this.db.withMerchant(merchantId, async (c) => {
      await assertLive(c, merchantId);
      const order = (await c.query('SELECT id, code, status, total, paid_amount, payment_method FROM orders WHERE client_ref = $1 FOR UPDATE', [clientRef])).rows[0];
      if (!order) throw notFound('Không tìm thấy đơn hàng');
      const amount = Number(order.total) - Number(order.paid_amount);
      if (order.status === 'cancelled' || order.status === 'done' || amount <= 0) throw new ApiError(HttpStatus.CONFLICT, 'ORDER_CLOSED', 'Đơn này không cần trả thêm tiền.');
      const method = order.payment_method as PaymentMethod;
      if (channel === 'zalo' && isGateway(method)) {
        throw new ApiError(HttpStatus.CONFLICT, 'PAYMENT_UNAVAILABLE', `Trong Zalo chưa trả được bằng ${GATEWAY_LABELS[method]}. Đơn đã được lưu, mở lại đơn để xem cách trả khác.`);
      }
      const adapter = isGateway(method) ? this.adapters[method] : undefined;
      const g = adapter ? (await c.query(`${ACTIVE} AND provider = $1 FOR SHARE`, [order.payment_method])).rows[0] : undefined;
      const keys = g && this.keysOf(g);
      if (!adapter || !keys) throw unavailable();

      const now = this.now();
      const open = await openPayment(c, order, now);
      if (open && open.expiresIn * 1000 > MIN_LEFT_MS) return { open };
      await requireFeature(c, 'wallet_gateways');
      const recent = (await c.query("SELECT status, qr_content, created_at FROM payment_intents WHERE order_id = $1 AND created_at > $2 ORDER BY id DESC", [order.id, new Date(now.getTime() - 3600_000)])).rows;
      if (recent.length >= PER_ORDER_PER_HOUR) throw tooManyRequests();
      if (recent[0]?.status === 'pending' && !recent[0].qr_content && now.getTime() - new Date(recent[0].created_at).getTime() < adapter.timeoutMs + CREATING_GRACE_MS) {
        throw new ApiError(HttpStatus.CONFLICT, 'PAYMENT_CREATING', 'Đang tạo mã. Đợi vài giây rồi bấm lại.');
      }
      const id = uuidv7();
      const ref = adapter.newRef(order.code, now, randomBytes(5).toString('hex'));
      const expiresAt = new Date(now.getTime() + EXPIRES_SECONDS * 1000);
      await c.query(
        `INSERT INTO payment_intents (id, merchant_id, order_id, gateway_id, provider_ref, amount, created_at, expires_at, next_check_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, merchantId, order.id, g.id, ref, amount, now, expiresAt, new Date(now.getTime() + CHECK_EVERY_MS)],
      );
      return { id, ref, amount, now, expiresAt, keys, adapter, code: order.code as string, gateway: g as { id: string; rejected_at: Date | null } };
    });
    if (plan.open) return plan.open;

    this.limiter.count(ip);
    const base = this.urls.publicBaseUrl.replace(/\/$/, '');
    const provider = plan.adapter.provider;
    const made = await plan.adapter.create(plan.keys, {
      ref: plan.ref,
      amount: plan.amount,
      description: `Thanh toán đơn ${plan.code}`,
      callbackUrl: `${base}/v1/public/webhooks/${provider}?merchantId=${merchantId}`,
      returnUrl: `${base}/v1/public/payments/return`,
      expiresInSeconds: EXPIRES_SECONDS,
      now: plan.now,
    });
    await this.db.withMerchant(merchantId, async (c) => {
      // Tạo hỏng thì khách chưa có mã để trả. Lời báo tiền về cho mã này (nếu có) vẫn được nhận.
      await c.query("UPDATE payment_intents SET qr_content = $2, status = CASE WHEN $2::text IS NULL THEN 'failed' ELSE status END, next_check_at = CASE WHEN $2::text IS NULL THEN NULL ELSE next_check_at END WHERE id = $1 AND status = 'pending'", [
        plan.id, made.ok ? made.qr : null,
      ]);
      if (made.ok ? plan.gateway.rejected_at : made.rejected) await c.query('UPDATE payment_gateways SET rejected_at = $2 WHERE id = $1', [plan.gateway.id, made.ok ? null : plan.now]);
    });
    if (!made.ok) {
      this.log.warn(`${GATEWAY_LABELS[provider]} không tạo được mã cho cửa hàng ${merchantId}${made.rejected ? ': cổng từ chối khóa hoặc chưa cấp quyền mã QR' : ''}`);
      if (made.amount) throw new ApiError(HttpStatus.CONFLICT, 'PAYMENT_UNAVAILABLE', `${GATEWAY_LABELS[provider]} không nhận số tiền của đơn này. Đơn đã được lưu, cửa hàng sẽ gọi bạn để thống nhất cách trả tiền.`);
      throw new ApiError(HttpStatus.BAD_GATEWAY, 'GATEWAY_ERROR', 'Chưa tạo được mã trả tiền. Đơn của bạn đã được lưu, bấm Thử lại.');
    }
    return view(provider, plan.amount, made.qr, plan.expiresAt, this.now());
  }

  /** Lời báo của ZaloPay. Mã trả lời theo tài liệu: 1 đã nhận, -1 sai chữ ký, 0 xin báo lại. */
  async zalopayCallback(merchantId: string, body: unknown): Promise<{ return_code: number; return_message: string }> {
    const r = await this.receive(merchantId, 'zalopay', readZaloPayCallback(body));
    if (r === 'ok') return { return_code: 1, return_message: 'success' };
    return r === 'refused' ? { return_code: -1, return_message: 'mac not equal' } : { return_code: 0, return_message: 'try again' };
  }

  /** Lời báo của MoMo: nhận rồi thì 204, không tin thì 401, lỗi của mình thì 500. */
  async momoIpn(merchantId: string, body: unknown): Promise<void> {
    const r = await this.receive(merchantId, 'momo', readIpn(body));
    if (r === 'refused') throw new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Invalid signature');
    if (r === 'error') throw new InternalServerErrorException();
  }

  /** Lời báo thật mà không phải tiền về (hết hạn, khách từ chối) thì nhận và bỏ qua: khoản đang chờ do tác vụ hỏi lại kết luận. */
  private async receive(merchantId: string, provider: GatewayProvider, cb: Callback | null): Promise<'ok' | 'refused' | 'error'> {
    if (!cb) return 'refused';
    try {
      return await this.db.withMerchant(merchantId, async (c) => {
        const g = (
          await c.query(
            `SELECT i.id, g.id AS gateway_id, g.callback_rejected_at, g.public_id, g.secrets_enc FROM payment_intents i JOIN payment_gateways g ON g.id = i.gateway_id
             WHERE i.provider_ref = $1 AND g.provider = $2`,
            [cb.ref, provider],
          )
        ).rows[0];
        const keys = g && this.keysOf(g);
        if (!keys) return 'refused';
        if (!cb.verify(keys)) {
          // Khóa nhận lời báo có thể sai: hỏi lại cổng ở lượt kế tiếp, mỗi khoản một lần để lời báo giả không bắt hỏi liên tục.
          await c.query("UPDATE payment_intents SET callback_refused_at = $2, next_check_at = $2 WHERE id = $1 AND status = 'pending' AND callback_refused_at IS NULL", [g.id, this.now()]);
          return 'refused';
        }
        if (g.callback_rejected_at) await c.query('UPDATE payment_gateways SET callback_rejected_at = NULL WHERE id = $1', [g.gateway_id]);
        if (cb.notice) await this.settle(c, merchantId, g.id, cb.notice);
        return 'ok';
      });
    } catch (e) {
      this.log.error(`Ghi nhận tiền từ ${GATEWAY_LABELS[provider]} lỗi`, e instanceof Error ? e.stack : String(e));
      return 'error';
    }
  }

  /** Ghi nhận đúng một lần, dù lời báo lặp hay trùng lúc với lần hỏi lại. Trả `false` khi khoản đã được ghi trước đó. */
  private async settle(c: PoolClient, merchantId: string, intentId: string, n: PaidNotice): Promise<boolean> {
    const i = (await c.query('SELECT order_id, amount, status FROM payment_intents WHERE id = $1 FOR UPDATE', [intentId])).rows[0];
    if (!i || i.status === 'paid') return false;
    const order = (await c.query('SELECT id, status, total, paid_amount FROM orders WHERE id = $1 FOR UPDATE', [i.order_id])).rows[0];
    const now = this.now();
    const paidAt = n.paidAt && n.paidAt < now ? n.paidAt : now;
    const review = (await applyPayment(c, merchantId, order, n.amount, paidAt)).review ?? (n.amount !== Number(i.amount) ? 'AMOUNT_MISMATCH' : null);
    await c.query(
      `UPDATE payment_intents SET status = 'paid', provider_txn_id = $2, paid_amount = $3, paid_at = $4, settled_at = $5, review = $6, next_check_at = NULL WHERE id = $1`,
      [intentId, n.txnId, n.amount, paidAt, now, review],
    );
    if (review) await alertReview(c, merchantId, intentId);
    return true;
  }

  /** Hỏi lại các khoản tới giờ, cho trường hợp lời báo không tới. Trả số khoản đã hỏi. */
  async checkDue(): Promise<number> {
    if (!Object.keys(this.adapters).length) return 0;
    const now = this.now();
    await this.db.pool.query('SELECT clear_retired_gateway_secrets($1)', [now]);
    const shops = (await this.db.pool.query<{ id: string }>('SELECT due_payment_merchants($1, 50) AS id', [now])).rows;
    let checked = 0;
    for (const { id: merchantId } of shops) {
      const due = await this.claim(merchantId, now);
      const done = await Promise.allSettled(due.map((i) => this.check(merchantId, i)));
      for (const d of done) if (d.status === 'rejected') this.log.error('Hỏi lại khoản đang chờ lỗi', d.reason instanceof Error ? d.reason.stack : String(d.reason));
      checked += due.length;
    }
    return checked;
  }

  /** Nhận việc và dời giờ hỏi kế tiếp trước khi gọi ra ngoài: hai tiến trình không hỏi trùng, tiến trình chết thì lượt sau hỏi lại. */
  private claim(merchantId: string, now: Date): Promise<DueIntent[]> {
    return this.db.withMerchant(merchantId, async (c) => {
      const { rows } = await c.query(
        `SELECT i.id, i.provider_ref, i.expires_at, g.provider, g.public_id, g.secrets_enc FROM payment_intents i JOIN payment_gateways g ON g.id = i.gateway_id
         WHERE i.next_check_at <= $1 ORDER BY i.next_check_at LIMIT ${BATCH} FOR UPDATE OF i SKIP LOCKED`,
        [now],
      );
      if (rows.length) await c.query('UPDATE payment_intents SET next_check_at = $2 WHERE id = ANY($1::uuid[])', [rows.map((r) => r.id), new Date(now.getTime() + 2 * CHECK_EVERY_MS)]);
      return rows.map((r) => ({ id: r.id, provider: r.provider, providerRef: r.provider_ref, expiresAt: new Date(r.expires_at), keys: this.keysOf(r) }));
    });
  }

  /**
   * Tiền có thật mà lời báo của khoản đó đã bị từ chối: khóa nhận lời báo của shop sai, nhắc chủ shop (S438).
   * Lời báo giả không tới được đây vì cổng phải xác nhận đã trả; lời báo đúng tới sau thì tự hết nhắc.
   */
  private async settleChecked(c: PoolClient, merchantId: string, intentId: string, n: PaidNotice): Promise<void> {
    if (!(await this.settle(c, merchantId, intentId, n))) return;
    await c.query(
      `UPDATE payment_gateways SET callback_rejected_at = $2
       WHERE id = (SELECT gateway_id FROM payment_intents WHERE id = $1 AND callback_refused_at IS NOT NULL)`,
      [intentId, this.now()],
    );
  }

  private async check(merchantId: string, i: DueIntent): Promise<void> {
    const adapter = this.adapters[i.provider];
    const r = i.keys && adapter ? await adapter.query(i.keys, i.providerRef) : ({ state: 'unknown' } as const);
    if (r.state === 'paid') return this.db.withMerchant(merchantId, (c) => this.settleChecked(c, merchantId, i.id, r.notice));
    const now = this.now().getTime();
    const last = i.expiresAt.getTime() + LAST_CHECK_AFTER_MS;
    const over = now >= (r.state === 'unpaid' ? last : last + GIVE_UP_MS);
    if (over && r.state === 'unknown') this.log.warn(`Khoản ${i.providerRef} của cửa hàng ${merchantId}: quá một ngày vẫn chưa hỏi được kết quả`);
    const next = over ? null : new Date(now < last ? Math.min(now + CHECK_EVERY_MS, last) : now + RETRY_LATE_MS);
    await this.db.withMerchant(merchantId, (c) =>
      c.query("UPDATE payment_intents SET next_check_at = $2, status = CASE WHEN $2::timestamptz IS NULL THEN 'expired' ELSE status END WHERE id = $1 AND status = 'pending'", [i.id, next]),
    );
  }
}
