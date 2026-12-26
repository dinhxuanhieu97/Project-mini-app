import { Inject, Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { ALERT_OPTIONS } from '../tokens';
import type { AlertOptions } from './alerts.service';
import type { MailMessage } from './mail-sender';

/** Hóa đơn nên xuất trong ngày nhận tiền; chờ quá mốc này thì nhắc. */
export const INVOICE_OVERDUE_HOURS = 24;
/** Nhắc tối đa một lần mỗi chu kỳ, gửi lỗi thì thử lại sau RETRY. */
const EVERY = '24 hours';
const RETRY = '30 minutes';

const vnDate = (d: Date) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);

/** Thư nhắc quản trị viên nền tảng. Không chứa tên hay thông tin của shop. */
export function invoiceReminderMessage(pending: number, overdue: number, oldestPaidAt: Date, portalUrl: string | null, adminUrl?: string | null): Omit<MailMessage, 'to'> {
  const base = adminUrl || portalUrl;
  const link = base && base.replace(/\/+$/, '') + (adminUrl ? '/invoices' : '/platform/invoices');
  const subject = `[Mini App Portal] ${overdue} hóa đơn tiền nạp chờ xuất quá ${INVOICE_OVERDUE_HOURS / 24} ngày`;
  const text = [
    `Có ${pending} hóa đơn tiền nạp chờ xuất, trong đó ${overdue} hóa đơn đã chờ quá ${INVOICE_OVERDUE_HOURS / 24} ngày (cũ nhất nhận tiền ngày ${vnDate(oldestPaidAt)}).`,
    'Hóa đơn cần lập tại thời điểm nhận tiền. Xuất trên phần mềm hóa đơn điện tử rồi ghi số vào trang quản trị.',
    ...(link ? ['', `Hóa đơn chờ xuất: ${link}`] : []),
    '',
    'Thư tự động từ Mini App Portal, gửi tối đa một lần mỗi ngày khi còn hóa đơn chờ quá hạn.',
  ].join('\n');
  return { subject, text };
}

/** Nhắc quản trị viên nền tảng xuất hóa đơn còn chờ (S85). Dùng SMTP của nền tảng; chưa cấu hình thì không gửi. */
@Injectable()
export class InvoiceRemindersService {
  constructor(
    private readonly db: DbService,
    @Inject(ALERT_OPTIONS) private readonly opts: AlertOptions,
  ) {}

  /** Một lượt. Trả 1 nếu đã gửi thư, 0 nếu không có gì để gửi hoặc gửi lỗi. */
  async run(): Promise<number> {
    const smtp = this.opts.platformSmtp;
    if (!smtp) return 0;
    const now = this.opts.now?.() ?? new Date();
    const r = (
      await this.db.pool.query('SELECT * FROM claim_invoice_reminder($1, $2::interval, $3::interval)', [now, `${INVOICE_OVERDUE_HOURS} hours`, EVERY])
    ).rows[0];
    if (!r) return 0;
    try {
      await this.opts.mailer.send(smtp, { to: (r.emails as string[]).slice(0, 10), ...invoiceReminderMessage(r.pending, r.overdue, new Date(r.oldest_paid_at), this.opts.portalUrl, this.opts.adminUrl) });
      return 1;
    } catch (e) {
      await this.db.pool.query('SELECT release_invoice_reminder($1, $2::interval, $3::interval, $4)', [now, EVERY, RETRY, e instanceof Error ? e.message : 'Gửi email thất bại.']);
      return 0;
    }
  }
}
