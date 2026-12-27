// Luồng chép từ PNTicket (alerts/staff-alerts.service.ts), đổi sang đơn hàng và RLS theo shop.
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { GATEWAY_LABELS, isGateway, type PaymentMethod, AlertSettingsInput, moneyLines, type AlertSettings, type BookingStatus, type FeedbackStatus, type OrderMoney, type OrderStatus, type PickupBranch } from '@saas/schema';
import type { PoolClient } from 'pg';
import { AuthService } from '../auth/auth.service';
import { ApiError, badRequest } from '../common/errors';
import { MAIL, localeOfShop, mailTime, mailVnd, type UserLocale } from '../common/mail-text';
import type { IpLimiter } from '../common/ip-limiter';
import { limiter, tooManyRequests, type RateLimits } from '../common/rate-limits';
import { DbService } from '../db/db.service';
import { openPaymentReview } from '../payments/review';
import { ALERT_OPTIONS, RATE_LIMITS } from '../tokens';
import { ALERT_FLAGS, lockBookings, syncBookingReminders, type AlertType, type BookingAlertType, type OrderAlertType } from './enqueue';
import { MailMessage, MailSender, SmtpConfig } from './mail-sender';
import { SecretBox } from './secret-box';

export interface AlertOptions {
  /** Chu kỳ tác vụ nền gửi thư (ms); dưới 1000 = tắt. */
  intervalMs: number;
  /** Địa chỉ Portal để gắn vào thư. */
  portalUrl: string | null;
  adminUrl?: string | null;
  secretKey: string;
  mailer: MailSender;
  /** SMTP của nền tảng cho thư hệ thống (nhắc gia hạn). Không đặt = không gửi thư hệ thống. */
  platformSmtp?: SmtpConfig | null;
  now?: () => Date;
}

/** Gửi lỗi thì thử lại sau 1, 2, 4, 8 phút rồi bỏ; lỗi cuối hiện trong Portal. */
export const ALERT_MAX_ATTEMPTS = 5;
/** Sự kiện cũ hơn mức này thì bỏ, tránh dội hàng loạt thư cũ khi tác vụ nền vừa bật lại. */
export const ALERT_STALE_MS = 6 * 3600_000;
/** Thời gian giữ một sự kiện đang gửi; tiến trình khác không lấy trùng trong lúc đó. */
const LEASE_MS = 5 * 60_000;
/** Mỗi lượt gửi tối đa 5 thư, mỗi thư tối đa 45 giây, vẫn dưới thời gian giữ. */
const BATCH = 5;
const HISTORY_WINDOW_MS = 7 * 86_400_000;
const HISTORY_LIMIT = 50;

type HistoryRow = { id: string; code: string; created_at: Date } & (
  { kind: 'order'; status: OrderStatus } | { kind: 'booking'; status: BookingStatus } | { kind: 'feedback'; status: FeedbackStatus }
);

/** `0912345678` → `0912***678`: thư đi qua hộp mail bên ngoài nên không ghi đủ số khách. */
export const maskPhone = (phone: string) => (phone.length >= 7 ? `${phone.slice(0, 4)}***${phone.slice(-3)}` : '***');

export interface AlertOrder extends OrderMoney {
  shopName: string;
  code: string;
  customerName: string;
  customerPhone: string;
  pickupBranch?: PickupBranch;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  items: { name: string; variant?: string | null; quantity: number }[];
}

/** Nội dung thư. Không gửi địa chỉ khách. */
export function alertMessage(type: OrderAlertType, o: AlertOrder, portalUrl: string | null, locale: UserLocale = 'vi'): Omit<MailMessage, 'to'> {
  const { order: t, colon, noReply } = MAIL[locale];
  const vnd = (n: number) => mailVnd(n, locale);
  const payment = o.paidAmount >= o.total && o.total > 0 ? t.paid : o.paymentMethod === 'cod' ? t.cod : isGateway(o.paymentMethod) ? (o.paidAmount > 0 ? t.gatewayPart : t.gatewayWaiting)(GATEWAY_LABELS[o.paymentMethod]) : o.paidAmount > 0 ? t.bankPart : t.bankWaiting;
  const paid = type === 'order_paid';
  const text = [
    paid ? t.paidHead : t.newHead,
    '',
    `${t.code}${colon}${o.code}`,
    `${t.customer}${colon}${o.customerName} · ${maskPhone(o.customerPhone)}`,
    ...o.items.map((i) => `- ${i.quantity} × ${i.name}${i.variant ? ` (${i.variant})` : ''}`),
    ...moneyLines(o).map((l) => `${t.money[l.key]}${l.code ? ` (${l.code})` : ''}${colon}${l.amount === null ? t.shippingLater : l.key === 'shipping' && l.amount === 0 ? t.shippingFree : vnd(l.amount)}`),
    `${t.total}${colon}${vnd(o.total)}`,
    ...(o.fulfillment === 'pickup' ? [`${t.pickup}${o.pickupBranch ? `${colon}${o.pickupBranch.name} · ${o.pickupBranch.address}` : ''}`] : []),
    `${t.payment}${colon}${payment}`,
    ...(portalUrl ? ['', `${t.see}${colon}${portalUrl.replace(/\/+$/, '')}/orders`] : []),
    '',
    noReply,
  ].join('\n');
  return { subject: `[${o.shopName}] ${(paid ? t.paidSubject : t.newSubject)(o.code, vnd(o.total))}`, text };
}

export interface AlertBooking {
  shopName: string;
  code: string;
  status: string;
  serviceName: string;
  staffName: string | null;
  startsAt: Date;
  customerName: string;
  customerPhone: string | null;
}

export function bookingMessage(type: BookingAlertType, b: AlertBooking, portalUrl: string | null, locale: UserLocale = 'vi'): Omit<MailMessage, 'to'> {
  const { booking: t, colon, noReply } = MAIL[locale];
  const reminder = type === 'booking_reminder';
  const time = mailTime(b.startsAt, locale);
  const text = [
    reminder ? t.remindHead : t.newHead,
    '',
    `${t.code}${colon}${b.code}`,
    `${t.time}${colon}${time}`,
    `${t.service}${colon}${b.serviceName}`,
    ...(b.staffName ? [`${t.staff}${colon}${b.staffName}`] : []),
    `${t.customer}${colon}${b.customerName}${b.customerPhone ? ` · ${maskPhone(b.customerPhone)}` : ''}`,
    ...(portalUrl ? ['', `${t.see}${colon}${portalUrl.replace(/\/+$/, '')}/bookings`] : []),
    '',
    noReply,
  ].join('\n');
  return { subject: `[${b.shopName}] ${reminder ? t.remindSubject : t.newSubject} ${b.code}${colon}${time}`, text };
}

const readSettings = async (c: PoolClient) => (await c.query('SELECT * FROM alert_settings')).rows[0];

function view(r: any): AlertSettings {
  return {
    enabled: r.enabled,
    smtpHost: r.smtp_host,
    smtpPort: r.smtp_port,
    smtpUser: r.smtp_user,
    ...(r.from_name ? { fromName: r.from_name } : {}),
    recipients: r.recipients,
    onNewOrder: r.on_new_order,
    onPaid: r.on_paid,
    onBooking: r.on_booking,
    onFeedback: r.on_feedback,
    ...(r.last_sent_at ? { lastSentAt: new Date(r.last_sent_at).toISOString() } : {}),
    ...(r.last_error ? { lastError: r.last_error } : {}),
  };
}

interface Claimed {
  id: string;
  type: AlertType;
  order_id: string | null;
  booking_id: string | null;
  feedback_id: string | null;
  payment_id: string | null;
  attempts: number;
  due_at: Date;
}

@Injectable()
export class AlertsService {
  private readonly box: SecretBox;
  private readonly testMail: IpLimiter;

  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
    @Inject(ALERT_OPTIONS) private readonly opts: AlertOptions,
    @Inject(RATE_LIMITS) limits: RateLimits,
  ) {
    this.box = new SecretBox(opts.secretKey);
    this.testMail = limiter(limits.testMailPerShop, 3600, limits, () => tooManyRequests('Bạn đã gửi thư thử nhiều lần. Vui lòng thử lại sau 1 giờ.'));
  }

  private now() {
    return this.opts.now?.() ?? new Date();
  }

  settings(merchantId: string): Promise<{ settings: AlertSettings | null }> {
    return this.db.withMerchant(merchantId, async (c) => {
      const row = await readSettings(c);
      return { settings: row ? view(row) : null };
    });
  }

  /** Lịch sử theo mô hình chuông PNTicket: mục gần đây vẫn hiện sau khi được xử lý. */
  history(merchantId: string) {
    const since = new Date(this.now().getTime() - HISTORY_WINDOW_MS);
    return this.db.withMerchant(merchantId, async (c) => {
      const { rows } = await c.query<HistoryRow>(
        `SELECT 'order' AS kind, id, code, status, created_at FROM orders
         WHERE merchant_id = $1 AND created_at >= $2
         UNION ALL
         SELECT 'booking' AS kind, id, code, status, created_at FROM bookings
         WHERE merchant_id = $1 AND source = 'online' AND created_at >= $2
         UNION ALL
         SELECT 'feedback' AS kind, id, code, status, created_at FROM feedback_tickets
         WHERE merchant_id = $1 AND created_at >= $2
         ORDER BY created_at DESC, id DESC, kind
         LIMIT $3`,
        [merchantId, since, HISTORY_LIMIT],
      );
      return {
        items: rows.map(({ kind, id, code, status, created_at }) => ({
          id: `${kind}:${id}`,
          kind,
          entityId: id,
          code,
          status,
          at: created_at.toISOString(),
        })),
      };
    });
  }

  /** Đổi máy chủ hoặc tài khoản gửi mà không nhập lại mật khẩu thì từ chối: mật khẩu cũ thuộc tài khoản cũ. */
  async save(merchantId: string, userId: string, body: unknown): Promise<{ settings: AlertSettings }> {
    const parsed = AlertSettingsInput.safeParse(body);
    if (!parsed.success) {
      throw badRequest(
        'Cấu hình email chưa đúng',
        parsed.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })),
      );
    }
    const d = parsed.data;
    await this.auth.confirmPassword(userId, d.password);
    // Mật khẩu ứng dụng Gmail được hiển thị theo nhóm 4 ký tự; người dùng hay dán kèm dấu cách.
    const smtpPassword = d.smtpHost === 'smtp.gmail.com' ? d.smtpPassword?.replace(/\s+/g, '') : d.smtpPassword;
    return this.db.withMerchant(merchantId, async (c) => {
      const old = await readSettings(c);
      const sameAccount = !!old && old.smtp_host === d.smtpHost && old.smtp_user === d.smtpUser;
      if (!smtpPassword && !sameAccount) throw badRequest('Nhập mật khẩu của tài khoản gửi mail', [{ path: ['smtpPassword'], message: 'Bắt buộc' }]);
      const sealed = smtpPassword ? this.box.seal(smtpPassword) : old.smtp_password_enc;
      const r = await c.query(
        `INSERT INTO alert_settings (merchant_id, enabled, smtp_host, smtp_port, smtp_user, smtp_password_enc, from_name, recipients, on_new_order, on_paid, on_booking, on_feedback)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, coalesce($12, true))
         ON CONFLICT (merchant_id) DO UPDATE SET enabled = EXCLUDED.enabled, smtp_host = EXCLUDED.smtp_host, smtp_port = EXCLUDED.smtp_port,
           smtp_user = EXCLUDED.smtp_user, smtp_password_enc = EXCLUDED.smtp_password_enc, from_name = EXCLUDED.from_name,
           recipients = EXCLUDED.recipients, on_new_order = EXCLUDED.on_new_order, on_paid = EXCLUDED.on_paid, on_booking = EXCLUDED.on_booking,
           on_feedback = coalesce($12, alert_settings.on_feedback), last_error = NULL, updated_at = now()
         RETURNING *`,
        [merchantId, d.enabled, d.smtpHost, d.smtpPort, d.smtpUser, sealed, d.fromName || null, d.recipients, d.onNewOrder, d.onPaid, d.onBooking, d.onFeedback ?? null],
      );
      // Lịch xác nhận trong lúc email đang tắt chưa có thư nhắc trong hàng đợi.
      await lockBookings(c, merchantId);
      await syncBookingReminders(c, merchantId, this.now());
      return { settings: view(r.rows[0]) };
    });
  }

  /** Gửi thư thử bằng cấu hình đã lưu (kể cả khi đang tắt báo). */
  async sendTest(merchantId: string): Promise<{ sentTo: string[] }> {
    const { row, locale } = await this.db.withMerchant(merchantId, async (c) => ({ row: await readSettings(c), locale: await localeOfShop(c, merchantId) }));
    if (!row) throw badRequest('Lưu cấu hình email trước khi gửi thử');
    this.testMail.hit(merchantId);
    const error = await this.trySend(row, MAIL[locale].test);
    await this.markResult(merchantId, error);
    if (error) throw new ApiError(HttpStatus.BAD_REQUEST, 'MAIL_FAILED', error);
    return { sentTo: row.recipients };
  }

  /** Một lượt gửi: nhận tối đa BATCH sự kiện đến hạn, gửi ngoài transaction, ghi kết quả. Trả số thư đã gửi. */
  async dispatchDue(): Promise<number> {
    const now = this.now();
    const shops = await this.db.pool.query<{ id: string }>('SELECT pending_alert_merchants($1, $2) AS id', [now, BATCH]);
    let budget = BATCH;
    let sent = 0;
    for (const { id: merchantId } of shops.rows) {
      if (budget <= 0) break;
      const claimed = await this.db.withMerchant(merchantId, async (c) => {
        const r = await c.query<Claimed>(
          `UPDATE alert_events SET attempts = attempts + 1, next_attempt_at = $2
           WHERE id IN (SELECT id FROM alert_events WHERE processed_at IS NULL AND (next_attempt_at IS NULL OR next_attempt_at <= $1)
                        ORDER BY created_at, id LIMIT $3 FOR UPDATE SKIP LOCKED)
           RETURNING id, type, order_id, booking_id, feedback_id, payment_id, attempts, due_at`,
          [now, new Date(now.getTime() + LEASE_MS), budget],
        );
        return r.rows;
      });
      budget -= claimed.length;
      for (const e of claimed) {
        // Lỗi DB giữa chừng: sự kiện chờ hết thời gian giữ rồi được nhận lại; các sự kiện khác vẫn chạy.
        if (await this.dispatchOne(merchantId, e, now).catch(() => false)) sent++;
      }
    }
    return sent;
  }

  private async dispatchOne(merchantId: string, e: Claimed, now: Date): Promise<boolean> {
    const active = await this.db.withMerchant(merchantId, async (c) => {
      if (e.type === 'booking_reminder') {
        // Đổi giờ có thể đóng thư trong lúc lô đang gửi các thư đứng trước nó.
        await lockBookings(c, merchantId);
        const { rowCount } = await c.query(
          'SELECT 1 FROM alert_events WHERE id = $1 AND processed_at IS NULL AND attempts = $2',
          [e.id, e.attempts],
        );
        if (!rowCount) return null;
      }
      return {
        settings: await readSettings(c),
        message: await this.compose(c, merchantId, e, now),
      };
    });
    if (!active) return false;
    const { settings, message } = active;
    const skip = (note: string) => this.finish(merchantId, e.id, note).then(() => false);
    if (!settings?.enabled || !settings[ALERT_FLAGS[e.type]]) return skip('Đã tắt báo email.');
    if (now.getTime() - new Date(e.due_at).getTime() > ALERT_STALE_MS) return skip('Bỏ qua: sự kiện quá cũ.');
    if (!message) return skip('Bỏ qua: không còn cần báo.');

    const error = await this.trySend(settings, message);
    if (!error || e.attempts >= ALERT_MAX_ATTEMPTS) await this.finish(merchantId, e.id, error);
    else {
      const retryAt = new Date(now.getTime() + 2 ** (e.attempts - 1) * 60_000);
      await this.db.withMerchant(merchantId, (c) => c.query('UPDATE alert_events SET next_attempt_at = $2, last_error = $3 WHERE id = $1', [e.id, retryAt, error]));
    }
    await this.markResult(merchantId, error).catch(() => undefined);
    return !error;
  }

  /** Soạn thư từ dữ liệu lúc gửi; null = đơn/lịch không còn, hoặc nhắc hẹn không còn ý nghĩa. */
  private async compose(c: PoolClient, merchantId: string, e: Claimed, now: Date): Promise<Omit<MailMessage, 'to'> | null> {
    const locale = await localeOfShop(c, merchantId);
    if (e.type === 'order_new' || e.type === 'order_paid') {
      const order = await this.alertOrder(c, merchantId, e.order_id!);
      return order && alertMessage(e.type, order, this.opts.portalUrl, locale);
    }
    if (e.type === 'payment_review') return this.alertPayment(c, merchantId, e.payment_id!, locale);
    if (e.type === 'feedback_new') return this.alertFeedback(c, e.feedback_id!, locale);
    const booking = await this.alertBooking(c, merchantId, e.booking_id!);
    if (!booking || booking.status === 'cancelled') return null;
    if (e.type === 'booking_reminder' && (booking.status !== 'confirmed' || booking.startsAt <= now)) return null;
    return bookingMessage(e.type, booking, this.opts.portalUrl, locale);
  }

  /** Không ghi nội dung chuyển khoản hay số tài khoản: thư đi qua hộp mail bên ngoài. */
  private async alertPayment(c: PoolClient, merchantId: string, id: string, locale: UserLocale): Promise<Omit<MailMessage, 'to'> | null> {
    const p = await openPaymentReview(c, id);
    if (!p) return null;
    const shop = (await c.query('SELECT name FROM merchants WHERE id = $1', [merchantId])).rows[0];
    const { payment: t, colon, noReply } = MAIL[locale];
    const portal = this.opts.portalUrl?.replace(/\/+$/, '');
    return {
      subject: `[${shop.name}] ${t.subject(mailVnd(p.amount, locale))}`,
      text: [
        t.head,
        '',
        `${t.amount}${colon}${mailVnd(p.amount, locale)}`,
        `${t.time}${colon}${mailTime(p.paidAt, locale)}`,
        ...(p.orderCode ? [`${t.order}${colon}${p.orderCode}`] : []),
        `${t.reason}${colon}${t.reasons[p.review]}`,
        ...(portal ? ['', `${t.see}${colon}${portal}/payments`] : []),
        '',
        noReply,
      ].join('\n'),
    };
  }

  private async alertFeedback(c: PoolClient, id: string, locale: UserLocale): Promise<Omit<MailMessage, 'to'> | null> {
    const { rows } = await c.query<{ shop_name: string; code: string; customer_phone: string }>(
      `SELECT m.name AS shop_name, f.code, f.customer_phone
       FROM feedback_tickets f JOIN merchants m ON m.id = f.merchant_id WHERE f.id = $1`,
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    const portal = this.opts.portalUrl?.replace(/\/+$/, '');
    const { feedback: t, colon, noReply } = MAIL[locale];
    return {
      subject: `[${row.shop_name}] ${t.subject} ${row.code}`,
      text: [
        t.head,
        `${t.code}${colon}${row.code}`,
        `${t.phone}${colon}${maskPhone(row.customer_phone)}`,
        ...(portal ? [`${t.see}${colon}${portal}/feedback`] : []),
        noReply,
      ].join('\n'),
    };
  }

  private async alertBooking(c: PoolClient, merchantId: string, bookingId: string): Promise<AlertBooking | null> {
    const r = await c.query(
      `SELECT m.name AS shop_name, b.code, b.status, b.service_name, b.staff_name, b.starts_at, b.customer_name, b.customer_phone
       FROM bookings b JOIN merchants m ON m.id = b.merchant_id WHERE b.id = $1 AND b.merchant_id = $2`,
      [bookingId, merchantId],
    );
    const b = r.rows[0];
    if (!b) return null;
    return {
      shopName: b.shop_name,
      code: b.code,
      status: b.status,
      serviceName: b.service_name,
      staffName: b.staff_name,
      startsAt: new Date(b.starts_at),
      customerName: b.customer_name,
      customerPhone: b.customer_phone,
    };
  }

  private async alertOrder(c: PoolClient, merchantId: string, orderId: string): Promise<AlertOrder | null> {
    const r = await c.query(
      `SELECT m.name AS shop_name, o.code, o.customer_name, o.customer_phone, o.subtotal, o.discount, o.shipping_fee, o.total, o.voucher_code, o.fulfillment, o.pickup_branch, o.paid_amount, o.payment_method,
              (SELECT json_agg(json_build_object('name', i.name, 'variant', i.variant, 'quantity', i.quantity) ORDER BY i.position) FROM order_items i WHERE i.order_id = o.id) AS items
       FROM orders o JOIN merchants m ON m.id = o.merchant_id WHERE o.id = $1 AND o.merchant_id = $2`,
      [orderId, merchantId],
    );
    const o = r.rows[0];
    if (!o) return null;
    return {
      shopName: o.shop_name,
      code: o.code,
      customerName: o.customer_name,
      customerPhone: o.customer_phone,
      subtotal: Number(o.subtotal),
      discount: Number(o.discount),
      ...(o.shipping_fee !== null ? { shippingFee: Number(o.shipping_fee) } : {}),
      total: Number(o.total),
      ...(o.voucher_code ? { voucherCode: o.voucher_code } : {}),
      fulfillment: o.fulfillment,
      ...(o.pickup_branch ? { pickupBranch: o.pickup_branch } : {}),
      paidAmount: Number(o.paid_amount),
      paymentMethod: o.payment_method,
      items: o.items,
    };
  }

  /** Trả null nếu gửi được, ngược lại là câu lỗi ngắn (không chứa mật khẩu). */
  private async trySend(row: any, message: Omit<MailMessage, 'to'>): Promise<string | null> {
    try {
      const config: SmtpConfig = {
        host: row.smtp_host,
        port: row.smtp_port,
        user: row.smtp_user,
        password: this.box.open(row.smtp_password_enc),
        fromName: row.from_name,
      };
      await this.opts.mailer.send(config, { to: row.recipients, ...message });
      return null;
    } catch (e) {
      return (e instanceof Error ? e.message : 'Gửi email thất bại.').slice(0, 300);
    }
  }

  private finish(merchantId: string, id: string, note: string | null) {
    return this.db.withMerchant(merchantId, (c) =>
      c.query('UPDATE alert_events SET processed_at = $2, next_attempt_at = NULL, last_error = $3 WHERE id = $1', [id, this.now(), note]),
    );
  }

  private markResult(merchantId: string, error: string | null) {
    return this.db.withMerchant(merchantId, (c) =>
      error
        ? c.query('UPDATE alert_settings SET last_error = $1', [error])
        : c.query('UPDATE alert_settings SET last_sent_at = $1, last_error = NULL', [this.now()]),
    );
  }
}
