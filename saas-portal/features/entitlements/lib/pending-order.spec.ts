import { api } from '../../../lib/client';
import type { AddonOrder } from './orders';
import { payPendingOrder, pendingOrderAction } from './pending-order';

jest.mock('../../../lib/client', () => ({ api: jest.fn() }));

const order: AddonOrder = {
  id: 'order', addonKey: 'storage-5gb', name: '+5 GB', status: 'pending', priceCredit: 299,
  months: 12, balanceCredit: 299, remainingVnd: 0, receivedVnd: 0,
  expiresAt: '2027-01-02T00:00:00.000Z', grantedUntil: null, payment: null,
};

it('S605: ví đủ cho đơn chờ thì mở bước xác nhận thay cho xem mã', () => {
  expect(pendingOrderAction(order)).toBe('wallet');
  expect(pendingOrderAction({ ...order, remainingVnd: 1_000 })).toBe('bank');
  expect(pendingOrderAction({ ...order, status: 'done' })).toBeUndefined();
});

it('S605: xác nhận lại luôn gửi đúng đơn và giá đã thấy', async () => {
  const post = jest.mocked(api);
  post.mockResolvedValue({ order: { ...order, status: 'done' }, grantedUntil: null });
  await payPendingOrder('shop', order);
  await payPendingOrder('shop', order);
  const call = ['/api/proxy/manage/addons/storage-5gb/orders', {
    method: 'POST', merchantId: 'shop',
    json: { pendingOrderId: 'order', priceCredit: 299, paymentMethod: 'pending-wallet' },
  }];
  expect(post.mock.calls).toEqual([call, call]);
});
