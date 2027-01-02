import { HttpStatus, Injectable } from '@nestjs/common';
import { ASSIGNABLE_REVIEWS, AssignPaymentInput, ReceivedInput, type AssignableOrder, type BankTransaction, type ManageOrder, type PaymentReview } from '@saas/schema';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { ApiError, badRequest, notFound } from '../common/errors';
import { DbService } from '../db/db.service';
import { manageOrder } from '../orders/orders.service';
import { applyPayment, type LockedOrder } from './apply';
import { HANDLING, NEEDS_CHECK, RECEIPTS, openReviewCount } from './review';
import { extractOrderCodes } from './sepay';

const LIST_SIZE = 50;
const CANDIDATES = 20;
const conflict = (code: string, message: string) => new ApiError(HttpStatus.CONFLICT, code, message);
const alreadyHandled = () => conflict('ALREADY_HANDLED', 'Khoản này vừa được người khác xử lý. Tải lại để xem.');
const left = (o: LockedOrder) => Number(o.total) - Number(o.paid_amount);

function view(t: any): BankTransaction {
  return {
    id: t.id,
    source: t.source,
    backfilled: t.backfilled,
    amount: Number(t.amount),
    content: t.content,
    accountNumber: t.account_number,
    ...(t.sub_account ? { vaNumber: t.sub_account } : {}),
    paidAt: new Date(t.transaction_at).toISOString(),
    ...(t.order_code ? { orderCode: t.order_code } : {}),
    ...(t.review ? { review: t.review as PaymentReview } : {}),
    needsCheck: t.needs_check,
    ...(t.action_id
      ? {
          handled: {
            id: t.action_id,
            kind: t.action_kind,
            by: t.action_by,
            at: new Date(t.action_at).toISOString(),
            ...(t.action_order ? { orderCode: t.action_order, amount: Number(t.action_amount) } : {}),
          },
        }
      : {}),
  };
}

/**
 * Người của shop xử lý tiền bằng tay: cộng khoản cần kiểm tra vào đơn, đánh dấu đã kiểm tra, ghi "Đã nhận tiền".
 * Mỗi việc lưu một dòng `payment_actions` kèm người làm; hoàn tác thì trả đơn về như trước và giữ nguyên dòng đó.
 * Thứ tự khóa luôn là khoản tiền trước, đơn sau, giống lúc nhận webhook.
 */
@Injectable()
export class HandlingService {
  constructor(private readonly db: DbService) {}

  /** Tiền về gần đây từ cả chuyển khoản lẫn cổng thanh toán, mới nhất trước. */
  list(merchantId: string, onlyOpen: boolean): Promise<{ items: BankTransaction[]; checkCount: number }> {
    // Lọc "cần kiểm tra" phải xét mọi khoản, không chỉ 50 khoản mới nhất.
    const from = onlyOpen
      ? `${RECEIPTS.bank} WHERE review IS NOT NULL UNION ALL ${RECEIPTS.gateway} AND i.review IS NOT NULL`
      : `(${RECEIPTS.bank} ORDER BY id DESC LIMIT ${LIST_SIZE}) UNION ALL (${RECEIPTS.gateway} ORDER BY i.settled_at DESC LIMIT ${LIST_SIZE})`;
    return this.db.withMerchant(merchantId, async (c) => {
      const r = await c.query(
        `SELECT t.*, ${NEEDS_CHECK} AS needs_check, o.code AS order_code,
                a.id AS action_id, a.kind AS action_kind, a.amount AS action_amount, a.created_at AS action_at, u.name AS action_by, ao.code AS action_order
         FROM (${from}) t ${HANDLING}
         LEFT JOIN orders o ON o.id = t.order_id LEFT JOIN orders ao ON ao.id = a.order_id LEFT JOIN users u ON u.id = a.created_by
         ${onlyOpen ? `WHERE ${NEEDS_CHECK}` : ''} ORDER BY t.received_at DESC, t.id DESC LIMIT ${LIST_SIZE}`,
      );
      return { items: r.rows.map(view), checkCount: await openReviewCount(c) };
    });
  }

  summary(merchantId: string): Promise<{ newCount: number }> {
    return this.db.withMerchant(merchantId, async (c) => ({ newCount: await openReviewCount(c) }));
  }

  /** Đơn còn thiếu tiền để chọn. Đơn có mã trong nội dung, rồi đơn thiếu đúng số tiền này, đứng trước. */
  orders(merchantId: string, id: string, q: string): Promise<{ items: AssignableOrder[] }> {
    return this.db.withMerchant(merchantId, async (c) => {
      const t = (await c.query('SELECT amount, content FROM bank_transactions WHERE id = $1', [id])).rows[0];
      if (!t) throw notFound('Không tìm thấy khoản tiền');
      const text = q.trim().slice(0, 80);
      const like = `%${text.replace(/[\\%_]/g, '\\$&')}%`;
      const r = await c.query(
        `SELECT code, customer_name, total - paid_amount AS remaining, created_at, code = ANY($1::text[]) AS named, total - paid_amount = $2 AS exact
         FROM orders WHERE status <> 'cancelled' AND paid_amount < total
           AND ($3 = '' OR code ILIKE $4 OR replace(code, '-', '') ILIKE $4 OR customer_name ILIKE $4 OR customer_phone LIKE $4)
         ORDER BY named DESC, exact DESC, id DESC LIMIT ${CANDIDATES}`,
        [extractOrderCodes(t.content), t.amount, text, like],
      );
      return {
        items: r.rows.map((o) => ({ code: o.code, customerName: o.customer_name, remaining: Number(o.remaining), createdAt: new Date(o.created_at).toISOString(), likely: o.named || o.exact })),
      };
    });
  }

  /** Cộng khoản này vào một đơn, tối đa bằng số đơn còn thiếu. `excess` là phần dư shop tự hoàn cho khách. */
  assign(merchantId: string, userId: string, id: string, body: unknown): Promise<{ orderCode: string; amount: number; excess: number }> {
    const parsed = AssignPaymentInput.safeParse(body);
    if (!parsed.success) throw badRequest('Chọn đơn hàng');
    return this.db.withMerchant(merchantId, async (c) => {
      const t = (await c.query('SELECT id, amount, review, transaction_at FROM bank_transactions WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!t) throw notFound('Không tìm thấy khoản tiền');
      if (!t.review || !ASSIGNABLE_REVIEWS.includes(t.review)) throw conflict('NOT_ASSIGNABLE', 'Khoản này đã được cộng vào đơn.');
      if ((await c.query('SELECT 1 FROM payment_actions WHERE bank_transaction_id = $1 AND undone_at IS NULL', [id])).rowCount) throw alreadyHandled();
      const order = (await c.query('SELECT id, code, status, total, paid_amount FROM orders WHERE code = $1 FOR UPDATE', [parsed.data.orderCode])).rows[0];
      if (!order) throw notFound('Không tìm thấy đơn hàng');
      const amount = await this.credit(c, merchantId, order, Number(t.amount), t.transaction_at);
      await c.query(
        `INSERT INTO payment_actions (id, merchant_id, kind, bank_transaction_id, order_id, amount, created_by) VALUES ($1, $2, 'ASSIGN', $3, $4, $5, $6)`,
        [uuidv7(), merchantId, id, order.id, amount, userId],
      );
      return { orderCode: order.code, amount, excess: Number(t.amount) - amount };
    });
  }

  /** Đã xem và không cần cộng vào đơn nào (tiền riêng, đã hoàn cho khách…). */
  dismiss(merchantId: string, userId: string, id: string): Promise<void> {
    return this.db.withMerchant(merchantId, async (c) => {
      const bank = (await c.query('SELECT review FROM bank_transactions WHERE id = $1 FOR UPDATE', [id])).rows[0];
      const t = bank ?? (await c.query("SELECT review FROM payment_intents WHERE id = $1 AND status = 'paid' FOR UPDATE", [id])).rows[0];
      if (!t) throw notFound('Không tìm thấy khoản tiền');
      if (!t.review) throw conflict('NOT_ASSIGNABLE', 'Khoản này đã được cộng vào đơn.');
      if ((await c.query('SELECT 1 FROM payment_actions WHERE (bank_transaction_id = $1 OR payment_intent_id = $1) AND undone_at IS NULL', [id])).rowCount) throw alreadyHandled();
      await c.query(
        `INSERT INTO payment_actions (id, merchant_id, kind, ${bank ? 'bank_transaction_id' : 'payment_intent_id'}, created_by) VALUES ($1, $2, 'DISMISS', $3, $4)`,
        [uuidv7(), merchantId, id, userId],
      );
    });
  }

  received(merchantId: string, userId: string, orderId: string, body: unknown): Promise<ManageOrder> {
    const parsed = ReceivedInput.safeParse(body);
    if (!parsed.success) throw badRequest('Số tiền không hợp lệ');
    return this.db.withMerchant(merchantId, async (c) => {
      const order = (await c.query('SELECT id, status, total, paid_amount FROM orders WHERE id = $1 FOR UPDATE', [orderId])).rows[0];
      if (!order) throw notFound('Không tìm thấy đơn hàng');
      if (order.status !== 'cancelled' && left(order) > 0 && left(order) !== parsed.data.amount) {
        throw conflict('AMOUNT_CHANGED', 'Đơn vừa có thêm tiền về. Xem lại số còn thiếu rồi bấm lại.');
      }
      const amount = await this.credit(c, merchantId, order, parsed.data.amount, new Date());
      await c.query(`INSERT INTO payment_actions (id, merchant_id, kind, order_id, amount, created_by) VALUES ($1, $2, 'RECEIVE', $3, $4, $5)`, [uuidv7(), merchantId, orderId, amount, userId]);
      return manageOrder(c, orderId);
    });
  }

  undo(merchantId: string, userId: string, id: string): Promise<void> {
    return this.db.withMerchant(merchantId, async (c) => {
      const a = (await c.query('UPDATE payment_actions SET undone_by = $2, undone_at = clock_timestamp() WHERE id = $1 AND undone_at IS NULL RETURNING order_id, amount', [id, userId])).rows[0];
      if (!a) throw conflict('ALREADY_UNDONE', 'Việc này đã được hoàn tác trước đó. Tải lại để xem.');
      // Đơn luôn thiếu tiền sau khi trừ, vì mỗi lần cộng không vượt quá số còn thiếu.
      if (a.order_id) await c.query('UPDATE orders SET paid_amount = paid_amount - $2, paid_at = NULL, updated_at = now() WHERE id = $1', [a.order_id, a.amount]);
    });
  }

  /** Cộng tay vào đơn đã khóa; trả số đã cộng. */
  private async credit(c: PoolClient, merchantId: string, order: LockedOrder, amount: number, paidAt: Date): Promise<number> {
    if (order.status === 'cancelled') throw conflict('ORDER_CANCELLED', 'Đơn này đã hủy nên không ghi nhận tiền được. Chọn đơn khác hoặc hoàn tiền cho khách.');
    const applied = Math.min(amount, left(order));
    if (applied <= 0) throw conflict('ORDER_PAID', 'Đơn này đã đủ tiền.');
    await applyPayment(c, merchantId, order, applied, paidAt, 'hand');
    return applied;
  }
}
