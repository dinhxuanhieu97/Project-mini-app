import type { AssignableOrder } from '@saas/schema';
import { api } from '../../../lib/client';
import { searchOrders } from './orderSearch';

jest.mock('../../../lib/client', () => ({ api: jest.fn() }));
const request = jest.mocked(api);
const order: AssignableOrder = {
  code: 'DH-TEST01', customerName: 'Khách thử', remaining: 100_000, createdAt: '2026-12-31T08:00:00Z', likely: false,
};

beforeEach(() => {
  jest.useFakeTimers();
  request.mockReset();
});
afterEach(() => jest.useRealTimers());

it('chỉ tìm truy vấn còn hiệu lực sau khi người dùng ngừng gõ', async () => {
  request.mockResolvedValue({ items: [order] });
  const show = jest.fn();
  const cancel = searchOrders('shop-test', 'txn-test', 'DH', show);
  cancel();
  searchOrders('shop-test', 'txn-test', 'DH-TEST01', show);

  await jest.advanceTimersByTimeAsync(299);
  expect(request).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(1);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith('/api/proxy/manage/payments/transactions/txn-test/orders?q=DH-TEST01', { merchantId: 'shop-test' });
  expect(show).toHaveBeenCalledWith({ kind: 'ready', items: [order] });
});

it.each(['success', 'failure'])('bỏ phản hồi cũ (%s) sau khi truy vấn mới lỗi', async (outcome) => {
  let finishOld!: () => void;
  request.mockImplementationOnce(() => new Promise((resolve, reject) => {
    finishOld = outcome === 'success' ? () => resolve({ items: [order] }) : () => reject(new Error('Lỗi cũ'));
  }));
  const error = new Error('Không tìm được đơn');
  request.mockRejectedValueOnce(error);
  const show = jest.fn();

  const cancel = searchOrders('shop-test', 'txn-test', '', show);
  await jest.advanceTimersByTimeAsync(0);
  expect(request).toHaveBeenCalledTimes(1);
  cancel();
  searchOrders('shop-test', 'txn-test', 'DH-TEST02', show);
  await jest.advanceTimersByTimeAsync(300);
  finishOld();
  await jest.advanceTimersByTimeAsync(0);

  expect(show.mock.calls).toEqual([[{ kind: 'error', error }]]);
});
