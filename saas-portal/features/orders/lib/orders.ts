/** Chữ và nút thao tác của trang Đơn hàng. Mã thuần, có test. */
import { ORDER_STATUSES, ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, moneyLines, nextStatuses, type Fulfillment, type ManageOrder, type OrderStatus } from '@saas/schema';

const ACTION_LABELS: Record<Exclude<OrderStatus, 'new'>, string> = {
  confirmed: 'Xác nhận đơn',
  shipping: 'Bắt đầu giao',
  done: 'Hoàn thành',
  cancelled: 'Hủy đơn',
};

/** Đơn khách tới lấy không có nút Bắt đầu giao. */
export function orderActions(status: OrderStatus, fulfillment: Fulfillment = 'delivery') {
  return nextStatuses({ status, fulfillment }).map((next) => ({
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

/** Các dòng tiền dưới danh sách món. Đơn đã xong hoặc hủy thì không nhắc phí chưa tính nữa. */
export const orderMoney = (o: Pick<ManageOrder, 'status' | 'subtotal' | 'discount' | 'shippingFee' | 'total' | 'fulfillment'>) =>
  moneyLines(o)
    .filter((l) => l.amount !== null || (o.status !== 'done' && o.status !== 'cancelled'))
    .map((l) => ({ key: l.key, label: l.label, value: l.amount === null ? 'chưa tính' : l.key === 'shipping' && l.amount === 0 ? 'Miễn phí' : vnd(l.amount) }));

/** Nơi nhận hàng, viết một dòng. */
export const orderPlace = (o: Pick<ManageOrder, 'fulfillment' | 'pickupBranch' | 'customer'>) =>
  o.fulfillment === 'delivery' ? `Giao tới: ${o.customer.address ?? ''}` : o.pickupBranch ? `Lấy tại: ${o.pickupBranch.name} · ${o.pickupBranch.address}` : 'Lấy tại cửa hàng';

/** Nhãn thanh toán trên thẻ đơn. */
export function paymentBadge(o: Pick<ManageOrder, 'paymentMethod' | 'paymentStatus' | 'paidAmount'>) {
  if (o.paymentMethod === 'cod' && o.paidAmount === 0) return { tone: 'cod', label: 'Trả khi nhận' };
  const label = PAYMENT_STATUS_LABELS[o.paymentStatus];
  return { tone: o.paymentStatus, label: o.paymentStatus === 'partial' ? `${label} · đã nhận ${vnd(o.paidAmount)}` : label };
}

/** Câu hỏi trước khi hủy. Đơn đã có tiền thì nhắc shop tự hoàn. */
export const cancelQuestion = (o: Pick<ManageOrder, 'code' | 'paidAmount'>) =>
  `Hủy đơn ${o.code}? Không khôi phục được.${o.paidAmount > 0 ? ` Đơn đã nhận ${vnd(o.paidAmount)}, bạn cần tự hoàn tiền cho khách.` : ''}`;
