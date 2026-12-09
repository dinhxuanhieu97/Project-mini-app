/** Chữ và nút thao tác của trang Đơn hàng. Mã thuần, có test. */
import { ORDER_STATUSES, ORDER_STATUS_LABELS, ORDER_TRANSITIONS, PAYMENT_STATUS_LABELS, type ManageOrder, type OrderStatus } from '@saas/schema';

const ACTION_LABELS: Record<Exclude<OrderStatus, 'new'>, string> = {
  confirmed: 'Xác nhận đơn',
  shipping: 'Bắt đầu giao',
  done: 'Hoàn thành',
  cancelled: 'Hủy đơn',
};

export function orderActions(status: OrderStatus) {
  return ORDER_TRANSITIONS[status].map((next) => ({
    next,
    label: ACTION_LABELS[next as Exclude<OrderStatus, 'new'>],
    /** Hủy là không quay lại được nên hỏi lại. */
    confirm: next === 'cancelled',
  }));
}

export const STATUS_FILTERS: { value: OrderStatus | ''; label: string }[] = [
  { value: '', label: 'Tất cả' },
  ...ORDER_STATUSES.map((s) => ({ value: s, label: ORDER_STATUS_LABELS[s] })),
];

export const emptyOrders = (status: OrderStatus | '') =>
  status ? `Không có đơn nào ở mục "${ORDER_STATUS_LABELS[status]}".` : 'Chưa có đơn hàng. Đơn khách đặt trong Mini App sẽ hiện ở đây.';

const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

/** Nhãn thanh toán trên thẻ đơn. */
export function paymentBadge(o: Pick<ManageOrder, 'paymentMethod' | 'paymentStatus' | 'paidAmount'>) {
  if (o.paymentMethod === 'cod' && o.paidAmount === 0) return { tone: 'cod', label: 'Trả khi nhận' };
  const label = PAYMENT_STATUS_LABELS[o.paymentStatus];
  return { tone: o.paymentStatus, label: o.paymentStatus === 'partial' ? `${label} · đã nhận ${vnd(o.paidAmount)}` : label };
}

/** Câu hỏi trước khi hủy. Đơn đã có tiền thì nhắc shop tự hoàn. */
export const cancelQuestion = (o: Pick<ManageOrder, 'code' | 'paidAmount'>) =>
  `Hủy đơn ${o.code}? Không khôi phục được.${o.paidAmount > 0 ? ` Đơn đã nhận ${vnd(o.paidAmount)}, bạn cần tự hoàn tiền cho khách.` : ''}`;
