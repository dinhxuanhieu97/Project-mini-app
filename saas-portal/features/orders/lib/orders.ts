/** Chữ và nút thao tác của trang Đơn hàng. Mã thuần, có test. */
import { GATEWAY_LABELS, ORDER_STATUSES, isGateway, moneyLines, nextStatuses, type Fulfillment, type ManageOrder, type OrderStatus } from '@saas/schema';
import type { Format } from '../../../lib/i18n/format';
import type { T } from '../../../lib/i18n/messages';

type OT = T<'orders'>;

/** Đơn khách tới lấy không có nút Bắt đầu giao. */
export function orderActions(status: OrderStatus, t: OT, fulfillment: Fulfillment = 'delivery') {
  return nextStatuses({ status, fulfillment }).map((next) => ({
    next,
    label: t(`action.${next as Exclude<OrderStatus, 'new'>}`),
    /** Hủy là không quay lại được nên hỏi lại. */
    confirm: next === 'cancelled',
  }));
}

export const STATUS_FILTERS: (OrderStatus | '')[] = ['', ...ORDER_STATUSES];

export const filterLabel = (status: OrderStatus | '', t: OT) => (status ? t(`status.${status}`) : t('all'));

export const emptyOrders = (status: OrderStatus | '', t: OT) => (status ? t('emptyFiltered', { status: t(`status.${status}`) }) : t('empty'));

/** Các dòng tiền dưới danh sách món. Đơn đã xong hoặc hủy thì không nhắc phí chưa tính nữa. */
export const orderMoney = (o: Pick<ManageOrder, 'status' | 'subtotal' | 'discount' | 'shippingFee' | 'total' | 'fulfillment' | 'voucherCode'>, t: OT, f: Format) =>
  moneyLines(o)
    .filter((l) => l.amount !== null || (o.status !== 'done' && o.status !== 'cancelled'))
    .map((l) => ({ key: l.key, label: `${t(`money.${l.key}`)}${l.code ? ` (${l.code})` : ''}`, value: l.amount === null ? t('money.unknown') : l.key === 'shipping' && l.amount === 0 ? t('money.free') : f.vnd(l.amount) }));

/** Nơi nhận hàng, viết một dòng. */
export const orderPlace = (o: Pick<ManageOrder, 'fulfillment' | 'pickupBranch' | 'customer'>, t: OT) =>
  o.fulfillment === 'delivery'
    ? t('place.delivery', { address: o.customer.address ?? '' })
    : o.pickupBranch
      ? t('place.pickupAt', { name: o.pickupBranch.name, address: o.pickupBranch.address })
      : t('place.pickup');

/** Nhãn thanh toán trên thẻ đơn. */
export function paymentBadge(o: Pick<ManageOrder, 'paymentMethod' | 'paymentStatus' | 'paidAmount'>, t: OT, f: Format) {
  if (o.paymentMethod === 'cod' && o.paidAmount === 0) return { tone: 'cod', label: t('payment.cod') };
  if (isGateway(o.paymentMethod) && o.paymentStatus !== 'paid') {
    return { tone: o.paymentStatus, label: o.paymentStatus === 'partial' ? t('payment.gatewayPartial', { amount: f.vnd(o.paidAmount) }) : t('payment.gatewayUnpaid', { name: GATEWAY_LABELS[o.paymentMethod] }) };
  }
  return {
    tone: o.paymentStatus,
    label: o.paymentStatus === 'partial' ? t('payment.partialReceived', { amount: f.vnd(o.paidAmount) }) : t(`payment.${o.paymentStatus}`),
  };
}

/** Đơn trả trước mà còn thiếu tiền thì shop tự ghi nhận được. Đơn trả khi nhận đã có nút Hoàn thành. */
export const canReceive = (o: Pick<ManageOrder, 'status' | 'paymentMethod' | 'paymentStatus'>) =>
  o.status !== 'cancelled' && o.paymentMethod !== 'cod' && o.paymentStatus !== 'paid';

/** Câu hỏi trước khi hủy. Đơn đã có tiền thì nhắc shop tự hoàn. */
export const cancelQuestion = (o: Pick<ManageOrder, 'code' | 'paidAmount'>, t: OT, f: Format) =>
  o.paidAmount > 0 ? t('cancelAskPaid', { code: o.code, amount: f.vnd(o.paidAmount) }) : t('cancelAsk', { code: o.code });
