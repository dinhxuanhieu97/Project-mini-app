/** Khoản tiền cần người của shop kiểm tra: một chỗ định nghĩa cho danh sách, số đếm ở menu và thư. */
import type { PaymentReview } from '@saas/schema';
import type { PoolClient } from 'pg';
import { enqueuePaymentAlert } from '../alerts/enqueue';

/** Tiền về từ chuyển khoản và từ cổng, cùng một dạng cột. */
export const RECEIPTS = {
  bank: `SELECT id, 'bank' AS source, amount, content, account_number, sub_account, transaction_at, review, order_id, received_at, backfilled FROM bank_transactions`,
  gateway: `SELECT i.id, g.provider AS source, i.paid_amount AS amount, COALESCE(i.provider_txn_id, i.provider_ref) AS content, g.public_id AS account_number,
                   NULL AS sub_account, i.paid_at AS transaction_at, i.review, i.order_id, i.settled_at AS received_at, false AS backfilled
            FROM payment_intents i JOIN payment_gateways g ON g.id = i.gateway_id WHERE i.status = 'paid'`,
};

/** Cách xử lý đang có hiệu lực của khoản `t`. */
export const HANDLING = 'LEFT JOIN payment_actions a ON a.undone_at IS NULL AND (a.bank_transaction_id = t.id OR a.payment_intent_id = t.id)';

/**
 * Tài khoản của shop thường có cả tiền không liên quan đơn hàng. Khoản không rõ của đơn nào chỉ tính là cần kiểm tra
 * khi số tiền bằng đúng số còn thiếu của một đơn chuyển khoản đặt trong 7 ngày trước đó. Chỉ xét khoản về trong 30 ngày.
 */
export const NEEDS_CHECK = `(a.id IS NULL AND t.review IS NOT NULL AND (t.review NOT IN ('UNMATCHED', 'OTHER_ACCOUNT') OR (
  t.received_at > now() - interval '30 days' AND EXISTS (
    SELECT 1 FROM orders x WHERE x.payment_method = 'bank' AND x.status <> 'cancelled' AND x.total - x.paid_amount = t.amount
      AND x.created_at BETWEEN t.transaction_at - interval '7 days' AND t.transaction_at + interval '5 minutes'))))`;

const OPEN = `FROM (${RECEIPTS.bank} WHERE review IS NOT NULL UNION ALL ${RECEIPTS.gateway} AND i.review IS NOT NULL) t ${HANDLING}`;

export const openReviewCount = async (c: PoolClient): Promise<number> => (await c.query(`SELECT count(*)::int AS n ${OPEN} WHERE ${NEEDS_CHECK}`)).rows[0].n;

export interface OpenReview {
  amount: number;
  paidAt: Date;
  review: PaymentReview;
  orderCode?: string;
}

/** Khoản này, nếu vẫn cần kiểm tra. */
export async function openPaymentReview(c: PoolClient, id: string): Promise<OpenReview | null> {
  const r = (await c.query(`SELECT t.amount, t.transaction_at, t.review, o.code ${OPEN} LEFT JOIN orders o ON o.id = t.order_id WHERE t.id = $1 AND ${NEEDS_CHECK}`, [id])).rows[0];
  return r ? { amount: Number(r.amount), paidAt: r.transaction_at, review: r.review, ...(r.code ? { orderCode: r.code } : {}) } : null;
}

export async function alertReview(c: PoolClient, merchantId: string, id: string): Promise<void> {
  if (await openPaymentReview(c, id)) await enqueuePaymentAlert(c, merchantId, id);
}
