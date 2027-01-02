import { ApiFail, api } from '../../../lib/client';
import { browserT } from '../../../lib/i18n/browser';
import type { AddonOrder, AddonOrderOpened, PaymentMethod } from './orders';

export function pendingOrderAction(order?: AddonOrder | null): PaymentMethod | undefined {
  if (order?.status === 'pending') return order.remainingVnd === 0 ? 'wallet' : 'bank';
}

/** Đơn đã có ID cố định. Xác nhận hoặc thử lại đều chỉ xử lý đúng đơn này. */
export async function payPendingOrder(merchantId: string, order: AddonOrder): Promise<AddonOrder> {
  const result = await api<AddonOrderOpened>(`/api/proxy/manage/addons/${order.addonKey}/orders`, {
    method: 'POST', merchantId,
    json: { pendingOrderId: order.id, priceCredit: order.priceCredit, paymentMethod: 'pending-wallet' },
  });
  if (result?.order?.id !== order.id) {
    throw new ApiFail(201, 'BAD_RESPONSE', browserT('errors')('unreadableWrite'));
  }
  return result.order;
}
