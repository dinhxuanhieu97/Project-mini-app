import { Inject, Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { ALERT_OPTIONS } from '../tokens';
import { ALERT_MAX_ATTEMPTS, type AlertOptions } from './alerts.service';
import type { MailMessage } from './mail-sender';

export type ReminderKind = '7d' | '1d' | 'expired';

const LEASE_MS = 5 * 60_000;
const BATCH = 10;

const vnDate = (d: Date) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);

/** Nội dung thư nhắc gia hạn. Không chứa dữ liệu khách của shop. */
export function reminderMessage(kind: ReminderKind, shopName: string, planName: string, expiresAt: Date, portalUrl: string | null): Omit<MailMessage, 'to'> {
  const date = vnDate(expiresAt);
  const subject =
    kind === 'expired' ? `[${shopName}] Gói ${planName} đã hết hạn, chỉnh sửa đang bị khóa`
    : kind === '1d' ? `[${shopName}] Gói ${planName} hết hạn ngày mai (${date})`
    : `[${shopName}] Gói ${planName} sắp hết hạn (${date})`;
  const body =
    kind === 'expired'
      ? [`Gói ${planName} của cửa hàng ${shopName} đã hết hạn ngày ${date}.`, 'Ứng dụng của khách và đơn hàng vẫn hoạt động bình thường, nhưng chưa sửa được giao diện, nội dung và ảnh cho đến khi gia hạn.']
      : [`Gói ${planName} của cửa hàng ${shopName} hết hạn ngày ${date}.`, 'Sau ngày này ứng dụng của khách vẫn chạy, nhưng giao diện, nội dung và ảnh sẽ bị khóa chỉnh sửa. Gia hạn trước để không gián đoạn.'];
  const text = [...body, ...(portalUrl ? ['', `Xem tài nguyên: ${portalUrl.replace(/\/+$/, '')}/usage`] : []), '', 'Thư tự động từ Mini App Portal, không cần trả lời.'].join('\n');
  return { subject, text };
}

interface Claimed {
  expires_at: Date;
  /** Hạn đúng như DB lưu (micro giây). `Date` của JS chỉ tới mili giây nên không dùng để so khớp dòng. */
  expires_key: string;
  kind: ReminderKind;
  attempts: number;
}

/**
 * Thư nhắc gia hạn: nền tảng gửi tới email các OWNER bằng SMTP của nền tảng (`platformSmtp`).
 * Chưa cấu hình thì không xếp hàng, không gửi.
 */
@Injectable()
export class PlanRemindersService {
  constructor(
    private readonly db: DbService,
    @Inject(ALERT_OPTIONS) private readonly opts: AlertOptions,
  ) {}

  private now() {
    return this.opts.now?.() ?? new Date();
  }

  get enabled(): boolean {
    return !!this.opts.platformSmtp;
  }

  /** Một lượt: xếp mốc mới đến hạn rồi gửi tối đa BATCH thư. Trả số thư đã gửi. */
  async run(): Promise<number> {
    if (!this.opts.platformSmtp) return 0;
    const now = this.now();
    await this.db.pool.query('SELECT enqueue_plan_reminders($1)', [now]);
    const shops = await this.db.pool.query<{ id: string }>('SELECT pending_plan_reminder_merchants($1, $2) AS id', [now, BATCH]);
    let sent = 0;
    for (const { id } of shops.rows) {
      const claimed = await this.db.withMerchant(id, async (c) =>
        (
          await c.query<Claimed>(
            `UPDATE plan_reminders SET attempts = attempts + 1, next_attempt_at = $2
             WHERE (merchant_id, expires_at, kind) IN (
               SELECT merchant_id, expires_at, kind FROM plan_reminders
               WHERE processed_at IS NULL AND (next_attempt_at IS NULL OR next_attempt_at <= $1)
               ORDER BY created_at LIMIT 3 FOR UPDATE SKIP LOCKED)
             RETURNING expires_at, expires_at::text AS expires_key, kind, attempts`,
            [now, new Date(now.getTime() + LEASE_MS)],
          )
        ).rows,
      );
      // Cùng một hạn có nhiều mốc (tác vụ nền tắt lâu): chỉ gửi mốc gần hạn nhất. Mốc của hạn cũ (đã gia hạn) do sendOne bỏ.
      const rank: Record<ReminderKind, number> = { '7d': 0, '1d': 1, expired: 2 };
      claimed.sort((a, b) => new Date(b.expires_at).getTime() - new Date(a.expires_at).getTime() || rank[b.kind] - rank[a.kind]);
      const done = new Set<string>();
      for (const r of claimed) {
        if (done.has(r.expires_key)) await this.finish(id, r, 'Bỏ qua: đã có mốc nhắc mới hơn.');
        else {
          done.add(r.expires_key);
          if (await this.sendOne(id, r, now).catch(() => false)) sent++;
        }
      }
    }
    return sent;
  }

  private async sendOne(merchantId: string, r: Claimed, now: Date): Promise<boolean> {
    const info = await this.db.withMerchant(merchantId, async (c) => {
      const m = (await c.query('SELECT m.name, m.status, m.plan_expires_at = $2::timestamptz AS same_expiry, p.name AS plan_name FROM merchants m JOIN plans p ON p.key = m.plan_key WHERE m.id = $1', [merchantId, r.expires_key])).rows[0];
      const owners = (
        await c.query(`SELECT u.email FROM merchant_members mm JOIN users u ON u.id = mm.user_id WHERE mm.merchant_id = $1 AND mm.role = 'OWNER' ORDER BY u.email`, [merchantId])
      ).rows.map((x) => x.email as string);
      return { m, owners };
    });
    const { m, owners } = info;
    // Đã gia hạn (hạn khác mốc đã xếp) hoặc shop bị tạm ngưng: không gửi nữa.
    if (!m || m.status !== 'active' || !m.same_expiry) {
      await this.finish(merchantId, r, 'Bỏ qua: hạn gói đã đổi.');
      return false;
    }
    if (owners.length === 0) {
      await this.finish(merchantId, r, 'Bỏ qua: cửa hàng không có chủ.');
      return false;
    }
    let error: string | null = null;
    try {
      await this.opts.mailer.send(this.opts.platformSmtp!, { to: owners.slice(0, 5), ...reminderMessage(r.kind, m.name, m.plan_name, new Date(r.expires_at), this.opts.portalUrl) });
    } catch (e) {
      error = (e instanceof Error ? e.message : 'Gửi email thất bại.').slice(0, 300);
    }
    if (!error || r.attempts >= ALERT_MAX_ATTEMPTS) await this.finish(merchantId, r, error);
    else {
      const retryAt = new Date(now.getTime() + 2 ** (r.attempts - 1) * 60_000);
      await this.db.withMerchant(merchantId, (c) =>
        c.query('UPDATE plan_reminders SET next_attempt_at = $4, last_error = $5 WHERE merchant_id = $1 AND expires_at = $2::timestamptz AND kind = $3', [merchantId, r.expires_key, r.kind, retryAt, error]),
      );
    }
    return !error;
  }

  private finish(merchantId: string, r: Claimed, note: string | null) {
    return this.db.withMerchant(merchantId, (c) =>
      c.query('UPDATE plan_reminders SET processed_at = $4, next_attempt_at = NULL, last_error = $5 WHERE merchant_id = $1 AND expires_at = $2::timestamptz AND kind = $3', [
        merchantId,
        r.expires_key,
        r.kind,
        this.now(),
        note,
      ]),
    );
  }
}
