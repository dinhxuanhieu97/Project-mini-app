import { CONTENT_KINDS, type ManageVoucher } from '@saas/schema';
import { toBlockData } from './preview';

it('xem trước chỉ có mã đang chạy và không ẩn, đúng dạng khách nhận (S195)', () => {
  const v: ManageVoucher = {
    id: 'v1', code: 'LAN20', name: '', type: 'percent', value: 20, maxDiscount: null, minSubtotal: 0, startsAt: '2026-12-01T00:00:00.000Z', endsAt: '2099-01-01T00:00:00.000Z',
    totalLimit: null, perCustomerLimit: 1, listed: true, style: 'stub', status: 'running', used: 0, saved: 0, locked: false,
  };
  const lists = Object.fromEntries(CONTENT_KINDS.map((k) => [k, []])) as unknown as Parameters<typeof toBlockData>[0];
  const data = toBlockData(lists, undefined, [v, { ...v, code: 'ANHET', listed: false }, { ...v, code: 'SAPCHAY', status: 'upcoming' }]);
  expect(data?.vouchers).toEqual([{ code: 'LAN20', name: '', type: 'percent', value: 20, minSubtotal: 0, endsAt: '2099-01-01T00:00:00.000Z', style: 'stub' }]);
  expect(toBlockData(lists)?.vouchers).toEqual([]);
});
