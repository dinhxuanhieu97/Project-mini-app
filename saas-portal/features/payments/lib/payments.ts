/** Quy tắc hiển thị của trang Thanh toán. Mã thuần, có test. */
import { ASSIGNABLE_REVIEWS, type Bank, type BankTransaction } from '@saas/schema';

export const PAYMENTS_BASE = '/api/proxy/manage/payments';

/** Chỉ hỏi số VA khi ngân hàng có thể cần, hoặc đã lưu một số để còn xóa được. */
export const needsVa = (bank: Bank | undefined, saved?: string) => !!saved || bank?.notice === 'va' || bank?.notice === 'maybe';

/** Khoản này làm được gì: chọn đơn, chỉ đánh dấu đã xong, hay không cần làm gì. */
export function txnActions(t: Pick<BankTransaction, 'source' | 'review' | 'handled'>): 'assign' | 'dismiss' | null {
  if (!t.review || t.handled) return null;
  return t.source === 'bank' && ASSIGNABLE_REVIEWS.includes(t.review) ? 'assign' : 'dismiss';
}
