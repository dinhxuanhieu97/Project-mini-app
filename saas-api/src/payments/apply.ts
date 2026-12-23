import type { PaymentReview } from '@saas/schema';
import type { PoolClient } from 'pg';
import { enqueueAlert } from '../alerts/enqueue';

/** Dòng đơn đã khóa bằng `FOR UPDATE`. */
export interface LockedOrder {
  id: string;
  status: string;
  total: string | number;
  paid_amount: string | number;
}

/**
 * Cộng một khoản tiền vừa về vào đơn, dùng chung cho chuyển khoản và cổng thanh toán.
 * Đơn đã hủy thì không cộng; tiền dư không cộng quá tổng đơn. Trả về lý do cần người kiểm tra, nếu có.
 */
export async function applyPayment(c: PoolClient, merchantId: string, order: LockedOrder, amount: number, paidAt: Date, by: 'provider' | 'hand' = 'provider'): Promise<Extract<PaymentReview, 'ORDER_CLOSED' | 'OVERPAID' | 'ALREADY_MARKED'> | null> {
  if (order.status === 'cancelled') return 'ORDER_CLOSED';
  const applied = Math.min(amount, Number(order.total) - Number(order.paid_amount));
  if (applied > 0) {
    await c.query(
      `UPDATE orders SET paid_amount = paid_amount + $2, paid_at = CASE WHEN paid_amount + $2 >= total THEN $3::timestamptz END, updated_at = now()
       WHERE id = $1`,
      [order.id, applied, paidAt],
    );
    // Người của shop tự ghi nhận thì không cần thư báo.
    if (by === 'provider' && Number(order.paid_amount) + applied >= Number(order.total)) await enqueueAlert(c, merchantId, 'order_paid', order.id);
  }
  if (amount <= applied) return null;
  // Shop bấm "Đã nhận tiền" rồi SePay hoặc ZaloPay mới báo: thường là cùng một khoản, đừng để shop tưởng khách trả dư.
  const marked = await c.query("SELECT 1 FROM payment_actions WHERE order_id = $1 AND kind = 'RECEIVE' AND undone_at IS NULL", [order.id]);
  return marked.rowCount ? 'ALREADY_MARKED' : 'OVERPAID';
}
