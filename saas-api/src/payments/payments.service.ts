import { HttpStatus, Injectable } from '@nestjs/common';
import { PaymentAccountInput, type BankTransaction, type GatewayProvider, type PaymentAccount, type PaymentReview } from '@saas/schema';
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
    private readonly gateways: GatewaysService,
  ) {}

  /** Khách trả trước được bằng cách nào. Không lộ số tài khoản hay mã ứng dụng. */
  options(merchantId: string, channel: Channel): Promise<{ bankTransfer: boolean; gateways: GatewayProvider[] }> {
    return this.db.withMerchant(merchantId, async (c) => {
      await assertLive(c, merchantId);
      return { bankTransfer: !!(await readAccount(c)), gateways: await this.gateways.offered(c, channel) };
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
      // Khóa trước rồi mới lấy giờ: đơn đang đặt với tài khoản cũ xong trước, nên luôn có giờ đặt trước `replaced_at`.
      const old = (await c.query('SELECT account_number FROM payment_accounts FOR UPDATE')).rows[0];
      if (old && old.account_number !== a.accountNumber) {
        await c.query(
          `INSERT INTO payment_account_history (merchant_id, account_number, replaced_at) VALUES ($1, $2, clock_timestamp())
           ON CONFLICT (merchant_id, account_number) DO UPDATE SET replaced_at = EXCLUDED.replaced_at`,
          [merchantId, old.account_number],
        );
      }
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

  /** Tiền về gần đây từ cả chuyển khoản lẫn cổng thanh toán, mới nhất trước. */
  transactions(merchantId: string): Promise<{ items: BankTransaction[] }> {
    return this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query(
        `SELECT t.*, o.code AS order_code FROM (
           (SELECT id, 'bank' AS source, amount, content, account_number, transaction_at, review, order_id, received_at
            FROM bank_transactions ORDER BY id DESC LIMIT ${LIST_SIZE})
           UNION ALL
           (SELECT i.id, g.provider, i.paid_amount, COALESCE(i.provider_txn_id, i.provider_ref), g.public_id, i.paid_at, i.review, i.order_id, i.settled_at
            FROM payment_intents i JOIN payment_gateways g ON g.id = i.gateway_id WHERE i.status = 'paid' ORDER BY i.settled_at DESC LIMIT ${LIST_SIZE})
         ) t LEFT JOIN orders o ON o.id = t.order_id ORDER BY t.received_at DESC, t.id DESC LIMIT ${LIST_SIZE}`,
      );
      return {
        items: r.rows.map((t) => ({
          id: t.id,
          source: t.source,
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
   * Không xét cách thanh toán: khách chọn trả khi nhận mà đã chuyển khoản thì shop không được thu lần hai.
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

      // Tài khoản shop đã thôi dùng chỉ còn nhận tiền cho đơn đặt trước lúc đổi.
      const retired = t.accountNumber !== account.account_number;
      if (retired && !(await c.query('SELECT 1 FROM payment_account_history WHERE account_number = $1', [t.accountNumber])).rowCount) {
        return void (await mark(null, 'OTHER_ACCOUNT'));
      }
      const codes = extractOrderCodes(t.content, t.code);
      const found = codes.length
        ? (
            await c.query(
              `SELECT id, status, total, paid_amount,
                      COALESCE(created_at <= (SELECT replaced_at FROM payment_account_history WHERE account_number = $2), false) AS before_change
               FROM orders WHERE code = ANY($1::text[]) ORDER BY id FOR UPDATE`,
              [codes, t.accountNumber],
            )
          ).rows
        : [];
      if (retired && (!found.length || (found.length === 1 && !found[0].before_change))) return void (await mark(null, 'OTHER_ACCOUNT'));
      if (found.length !== 1) return void (await mark(null, found.length ? 'AMBIGUOUS' : 'UNMATCHED'));

      const order = found[0];
      await mark(order.id, await applyPayment(c, merchantId, order, t.amount, paidAt));
    });
  }
}
