import { HttpStatus, Injectable } from '@nestjs/common';
import { PaymentAccountInput, type BankTransaction, type PaymentAccount, type PaymentReview } from '@saas/schema';
import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { enqueueAlert } from '../alerts/enqueue';
import { AuthService } from '../auth/auth.service';
import { ApiError, badRequest, notFound } from '../common/errors';
import { assertLive } from '../content/content.service';
import { DbService } from '../db/db.service';
import { SepayWebhook, extractOrderCodes, hashWebhookKey, verifyApiKeyHeader } from './sepay';

const LIST_SIZE = 50;
const newWebhookKey = () => randomBytes(24).toString('base64url');
const webhookDenied = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Webhook không hợp lệ');

function accountView(r: any): PaymentAccount {
  return { bankCode: r.bank_code, accountNumber: r.account_number, accountName: r.account_name, updatedAt: new Date(r.updated_at).toISOString() };
}

const readAccount = async (c: PoolClient) => (await c.query('SELECT * FROM payment_accounts')).rows[0];

@Injectable()
export class PaymentsService {
  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
  ) {}

  /** Khách có chọn được "chuyển khoản" không. Không lộ số tài khoản. */
  options(merchantId: string): Promise<{ bankTransfer: boolean }> {
    return this.db.withMerchant(merchantId, async (c) => {
      await assertLive(c, merchantId);
      return { bankTransfer: !!(await readAccount(c)) };
    });
  }

  account(merchantId: string): Promise<{ account: PaymentAccount | null }> {
    return this.db.withMerchant(merchantId, async (c) => {
      const a = await readAccount(c);
      return { account: a ? accountView(a) : null };
    });
  }

  /** Lần cài đầu sinh khóa webhook và trả về đúng một lần; sửa tài khoản thì giữ khóa cũ. */
  async saveAccount(merchantId: string, userId: string, body: unknown): Promise<{ account: PaymentAccount; webhookKey?: string }> {
    const parsed = PaymentAccountInput.safeParse(body);
    if (!parsed.success) {
      throw badRequest(
        'Thông tin tài khoản chưa đúng',
        parsed.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })),
      );
    }
    const a = parsed.data;
    await this.auth.confirmPassword(userId, a.password);
    const key = newWebhookKey();
    return this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query(
        `INSERT INTO payment_accounts (merchant_id, bank_code, account_number, account_name, webhook_key_hash)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (merchant_id) DO UPDATE SET bank_code = EXCLUDED.bank_code, account_number = EXCLUDED.account_number,
           account_name = EXCLUDED.account_name, updated_at = now()
         RETURNING *, (xmax = 0) AS created`,
        [merchantId, a.bankCode, a.accountNumber, a.accountName, hashWebhookKey(key)],
      );
      return { account: accountView(r.rows[0]), ...(r.rows[0].created ? { webhookKey: key } : {}) };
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
      return { webhookKey: key };
    });
  }

  transactions(merchantId: string): Promise<{ items: BankTransaction[] }> {
    return this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query(
        `SELECT t.id, t.amount, t.content, t.account_number, t.transaction_at, t.review, o.code AS order_code
         FROM bank_transactions t LEFT JOIN orders o ON o.id = t.order_id ORDER BY t.id DESC LIMIT ${LIST_SIZE}`,
      );
      return {
        items: r.rows.map((t) => ({
          id: t.id,
          amount: Number(t.amount),
          content: t.content,
          accountNumber: t.account_number,
          paidAt: new Date(t.transaction_at).toISOString(),
          ...(t.order_code ? { orderCode: t.order_code } : {}),
          ...(t.review ? { review: t.review as PaymentReview } : {}),
        })),
      };
    });
  }

  /**
   * Webhook SePay của một shop. Kiểm khóa trước khi đọc nội dung; ghi giao dịch và cộng tiền vào đơn
   * trong cùng một transaction. SePay gửi lặp cùng `id` thì không cộng lần hai.
   */
  ingest(merchantId: string, authorization: string | undefined, body: unknown): Promise<void> {
    return this.db.withMerchant(merchantId, async (c) => {
      const account = await readAccount(c);
      if (!account || !verifyApiKeyHeader(authorization, account.webhook_key_hash)) throw webhookDenied();
      const parsed = SepayWebhook.safeParse(body);
      if (!parsed.success) throw badRequest('Dữ liệu giao dịch không hợp lệ');
      const t = parsed.data;
      if (t.direction !== 'in' || t.amount <= 0) return;

      const id = uuidv7();
      // Giờ giao dịch do ngân hàng báo; không tin giờ ở tương lai.
      const paidAt = new Date(Math.min(t.transactionAt.getTime(), Date.now()));
      const inserted = await c.query(
        `INSERT INTO bank_transactions (id, merchant_id, provider_txn_id, account_number, amount, content, reference_code, transaction_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (merchant_id, account_number, provider_txn_id) DO NOTHING`,
        [id, merchantId, t.providerTxnId, t.accountNumber, t.amount, t.content, t.referenceCode, paidAt],
      );
      if (!inserted.rowCount) return;
      const mark = (orderId: string | null, review: PaymentReview | null) =>
        c.query('UPDATE bank_transactions SET order_id = $2, review = $3 WHERE id = $1', [id, orderId, review]);

      if (t.accountNumber !== account.account_number) return void (await mark(null, 'OTHER_ACCOUNT'));
      const codes = extractOrderCodes(t.content, t.code);
      const found = codes.length
        ? (await c.query('SELECT id, status, total, paid_amount FROM orders WHERE code = ANY($1::text[]) ORDER BY id FOR UPDATE', [codes])).rows
        : [];
      if (found.length !== 1) return void (await mark(null, found.length ? 'AMBIGUOUS' : 'UNMATCHED'));

      const order = found[0];
      if (order.status === 'cancelled') return void (await mark(order.id, 'ORDER_CLOSED'));
      const applied = Math.min(t.amount, Number(order.total) - Number(order.paid_amount));
      if (applied > 0) {
        await c.query(
          `UPDATE orders SET paid_amount = paid_amount + $2, paid_at = CASE WHEN paid_amount + $2 >= total THEN $3::timestamptz END, updated_at = now()
           WHERE id = $1`,
          [order.id, applied, paidAt],
        );
        if (Number(order.paid_amount) + applied >= Number(order.total)) await enqueueAlert(c, merchantId, 'order_paid', order.id);
      }
      await mark(order.id, t.amount > applied ? 'OVERPAID' : null);
    });
  }
}
