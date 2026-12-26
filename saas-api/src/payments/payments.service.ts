import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PaymentAccountInput, type GatewayProvider, type PaymentAccount, type PaymentReview, type SepayStatus } from '@saas/schema';
import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { AuthService } from '../auth/auth.service';
import type { Channel } from '../common/channel';
import { ApiError, badRequest, notFound } from '../common/errors';
import { assertLive } from '../content/content.service';
import { DbService } from '../db/db.service';
import { applyPayment } from './apply';
import { GatewaysService } from './gateways.service';
import { ZaloCheckoutService } from './zalo-checkout.service';
import { alertReview } from './review';
import { SepayWebhook, extractOrderCodes, hashWebhookKey, paidInto, receivingNumbers, verifyApiKeyHeader } from './sepay';

const newWebhookKey = () => randomBytes(24).toString('base64url');
const webhookDenied = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Webhook không hợp lệ');

function accountView(r: any): PaymentAccount {
  return { bankCode: r.bank_code, accountNumber: r.account_number, ...(r.va_number ? { vaNumber: r.va_number } : {}), accountName: r.account_name, updatedAt: new Date(r.updated_at).toISOString() };
}

function statusView(r: any): SepayStatus {
  const [ok, failed] = [r?.last_ok_at, r?.last_error_at].map((d) => (d ? new Date(d) : undefined));
  if (failed && (!ok || failed > ok)) return { state: 'error', at: failed.toISOString(), error: r.last_error };
  return ok ? { state: 'ok', at: ok.toISOString() } : { state: 'waiting' };
}

const resetStatus = (c: PoolClient) => c.query('UPDATE sepay_status SET last_ok_at = NULL, last_error_at = NULL, last_error = NULL');

const readAccount = async (c: PoolClient) => (await c.query('SELECT * FROM payment_accounts')).rows[0];

@Injectable()
export class PaymentsService {
  private readonly log = new Logger(PaymentsService.name);

  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
    private readonly gateways: GatewaysService,
    private readonly checkout: ZaloCheckoutService,
  ) {}

  /** Khách trả trước được bằng cách nào. Không lộ số tài khoản hay mã ứng dụng. */
  options(merchantId: string, channel: Channel): Promise<{ bankTransfer: boolean; gateways: GatewayProvider[] }> {
    return this.db.withMerchant(merchantId, async (c) => {
      await assertLive(c, merchantId);
      return { bankTransfer: !this.checkout.hidesBank(channel) && !!(await readAccount(c)), gateways: await this.gateways.offered(c, channel) };
    });
  }

  account(merchantId: string): Promise<{ account: PaymentAccount | null; sepay: SepayStatus }> {
    return this.db.withMerchant(merchantId, async (c) => {
      const a = await readAccount(c);
      const status = (await c.query('SELECT * FROM sepay_status')).rows[0];
      return { account: a ? accountView(a) : null, sepay: statusView(status) };
    });
  }

  /** Lần cài đầu sinh khóa webhook và trả về đúng một lần; sửa tài khoản thì giữ khóa cũ. */
  async saveAccount(merchantId: string, userId: string, body: unknown): Promise<{ account: PaymentAccount; sepay: SepayStatus; webhookKey?: string }> {
    const parsed = PaymentAccountInput.safeParse(body);
    if (!parsed.success) {
      throw badRequest(
        'Thông tin tài khoản chưa đúng',
        parsed.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })),
      );
    }
    const a = { ...parsed.data, vaNumber: parsed.data.vaNumber || null };
    await this.auth.confirmPassword(userId, a.password);
    const key = newWebhookKey();
    return this.db.withMerchant(merchantId, async (c) => {
      // Khóa trước rồi mới lấy giờ: đơn đang đặt với tài khoản cũ xong trước, nên luôn có giờ đặt trước `replaced_at`.
      const old = (await c.query('SELECT account_number, va_number FROM payment_accounts FOR UPDATE')).rows[0];
      const current = [a.accountNumber, a.vaNumber];
      for (const number of [old?.account_number, old?.va_number]) {
        if (!number || current.includes(number)) continue;
        await c.query(
          `INSERT INTO payment_account_history (merchant_id, account_number, replaced_at) VALUES ($1, $2, clock_timestamp())
           ON CONFLICT (merchant_id, account_number) DO UPDATE SET replaced_at = EXCLUDED.replaced_at`,
          [merchantId, number],
        );
      }
      // Đổi tài khoản thì phải nối SePay lại: tin nhận được trước đó không nói gì về tài khoản mới.
      if (old && old.account_number !== a.accountNumber) await resetStatus(c);
      const r = await c.query(
        `INSERT INTO payment_accounts (merchant_id, bank_code, account_number, account_name, webhook_key_hash, va_number)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (merchant_id) DO UPDATE SET bank_code = EXCLUDED.bank_code, account_number = EXCLUDED.account_number,
           account_name = EXCLUDED.account_name, va_number = EXCLUDED.va_number, updated_at = now()
         RETURNING *, (xmax = 0) AS created`,
        [merchantId, a.bankCode, a.accountNumber, a.accountName, hashWebhookKey(key), a.vaNumber],
      );
      const status = (await c.query('SELECT * FROM sepay_status')).rows[0];
      return { account: accountView(r.rows[0]), sepay: statusView(status), ...(r.rows[0].created ? { webhookKey: key } : {}) };
    });
  }

  async rotateKey(merchantId: string, userId: string, body: unknown): Promise<{ webhookKey: string }> {
    const password = (body as { password?: unknown } | null)?.password;
    if (typeof password !== 'string' || !password) throw badRequest('Nhập mật khẩu đăng nhập');
    await this.auth.confirmPassword(userId, password);
    const key = newWebhookKey();
    return this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query('UPDATE payment_accounts SET webhook_key_hash = $1, updated_at = now()', [hashWebhookKey(key)]);
      if (!r.rowCount) throw notFound('Chưa cài tài khoản nhận tiền');
      await resetStatus(c);
      return { webhookKey: key };
    });
  }

  /**
   * Webhook SePay của một shop. Kiểm khóa trước khi đọc nội dung; ghi giao dịch và cộng tiền vào đơn
   * trong cùng một transaction. SePay gửi lặp cùng `id` thì không cộng lần hai.
   * Không xét cách thanh toán: khách chọn trả khi nhận mà đã chuyển khoản thì shop không được thu lần hai.
   */
  async ingest(merchantId: string, authorization: string | undefined, body: unknown): Promise<void> {
    let heard: 'ok' | 'OTHER_ACCOUNT' | null;
    try {
      heard = await this.record(merchantId, authorization, body);
    } catch (e) {
      if (e instanceof ApiError) await this.note(merchantId, e.getStatus() === HttpStatus.UNAUTHORIZED ? 'BAD_KEY' : 'BAD_DATA');
      throw e;
    }
    if (heard) await this.note(merchantId, heard);
  }

  /**
   * Ghi tình trạng nối SePay cho Portal, ở transaction riêng: lỗi ở đây không được làm hỏng việc ghi tiền.
   * Ai cũng gửi được tin sai khóa nên tin lỗi cùng loại chỉ ghi mỗi phút một lần.
   */
  private async note(merchantId: string, heard: 'ok' | NonNullable<SepayStatus['error']>): Promise<void> {
    try {
      await this.db.withMerchant(merchantId, (c) =>
        heard === 'ok'
          ? c.query(
              `INSERT INTO sepay_status (merchant_id, last_ok_at) VALUES ($1, clock_timestamp())
               ON CONFLICT (merchant_id) DO UPDATE SET last_ok_at = EXCLUDED.last_ok_at`,
              [merchantId],
            )
          : c.query(
              `INSERT INTO sepay_status AS s (merchant_id, last_error_at, last_error)
               SELECT $1, clock_timestamp(), $2 WHERE EXISTS (SELECT 1 FROM payment_accounts)
               ON CONFLICT (merchant_id) DO UPDATE SET last_error_at = EXCLUDED.last_error_at, last_error = EXCLUDED.last_error
               WHERE (s.last_error IS DISTINCT FROM EXCLUDED.last_error OR s.last_error_at < now() - interval '1 minute')
                 AND (EXCLUDED.last_error <> 'OTHER_ACCOUNT' OR s.last_ok_at IS NULL)`,
              [merchantId, heard],
            ),
      );
    } catch (e) {
      this.log.error('Ghi tình trạng SePay lỗi', e instanceof Error ? e.stack : String(e));
    }
  }

  /** Trả 'ok' khi tin nói về tài khoản đang cài, 'OTHER_ACCOUNT' khi về tài khoản shop chưa từng cài, null khi về tài khoản cũ. */
  private record(merchantId: string, authorization: string | undefined, body: unknown): Promise<'ok' | 'OTHER_ACCOUNT' | null> {
    return this.db.withMerchant(merchantId, async (c) => {
      const account = await readAccount(c);
      if (!account || !verifyApiKeyHeader(authorization, account.webhook_key_hash)) throw webhookDenied();
      const parsed = SepayWebhook.safeParse(body);
      if (!parsed.success) {
        // Chỉ ghi tên trường sai: nội dung tin có tên người chuyển và số tài khoản.
        this.log.warn(`SePay gửi tin không đọc được cho cửa hàng ${merchantId}: ${parsed.error.issues.map((i) => i.path.join('.') || 'body').join(', ')}`);
        throw badRequest('Dữ liệu giao dịch không hợp lệ');
      }
      const t = parsed.data;
      const numbers = receivingNumbers(t);
      const retired = !paidInto(t, { accountNumber: account.account_number, vaNumber: account.va_number });
      // Số shop đã thôi dùng chỉ còn nhận tiền cho đơn đặt trước lúc đổi.
      const replacedAt = retired ? (await c.query('SELECT max(replaced_at) AS at FROM payment_account_history WHERE upper(account_number) = ANY($1::text[])', [numbers])).rows[0].at : null;
      const heard = !retired ? 'ok' : replacedAt ? null : 'OTHER_ACCOUNT';
      if (t.direction !== 'in' || t.amount <= 0) return heard;

      const id = uuidv7();
      // Giờ giao dịch do ngân hàng báo; không tin giờ ở tương lai.
      const paidAt = new Date(Math.min(t.transactionAt.getTime(), Date.now()));
      const inserted = await c.query(
        `INSERT INTO bank_transactions (id, merchant_id, provider_txn_id, account_number, sub_account, amount, content, reference_code, transaction_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (merchant_id, account_number, provider_txn_id) DO NOTHING`,
        [id, merchantId, t.providerTxnId, t.accountNumber, t.subAccount, t.amount, t.content, t.referenceCode, paidAt],
      );
      if (!inserted.rowCount) return heard;
      const mark = async (orderId: string | null, review: PaymentReview | null) => {
        await c.query('UPDATE bank_transactions SET order_id = $2, review = $3 WHERE id = $1', [id, orderId, review]);
        if (review) await alertReview(c, merchantId, id);
        return heard;
      };

      if (retired && !replacedAt) return mark(null, 'OTHER_ACCOUNT');
      const codes = extractOrderCodes(t.content, t.code);
      const found = codes.length
        ? (
            await c.query(
              `SELECT id, status, total, paid_amount, COALESCE(created_at <= $2::timestamptz, false) AS before_change
               FROM orders WHERE code = ANY($1::text[]) ORDER BY id FOR UPDATE`,
              [codes, replacedAt],
            )
          ).rows
        : [];
      if (retired && (!found.length || (found.length === 1 && !found[0].before_change))) return mark(null, 'OTHER_ACCOUNT');
      if (found.length !== 1) return mark(null, found.length ? 'AMBIGUOUS' : 'UNMATCHED');

      const order = found[0];
      return mark(order.id, await applyPayment(c, merchantId, order, t.amount, paidAt));
    });
  }
}
