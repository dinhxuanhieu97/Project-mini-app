import { ORDER_STATUSES } from '@saas/schema';
import { STATUS_FILTERS, emptyOrders, orderActions } from './orders';

describe('trang Đơn hàng', () => {
  it('nút đi theo trạng thái; hủy cần hỏi lại; đơn đã xong thì hết nút', () => {
    expect(orderActions('new').map((a) => a.label)).toEqual(['Xác nhận đơn', 'Hủy đơn']);
    expect(orderActions('new').map((a) => a.confirm)).toEqual([false, true]);
    expect(orderActions('done')).toEqual([]);
    expect(orderActions('cancelled')).toEqual([]);
    for (const s of ORDER_STATUSES) for (const a of orderActions(s)) expect(a.label).toBeTruthy();
  });

  it('bộ lọc đủ trạng thái, chữ lúc trống theo bộ lọc', () => {
    expect(STATUS_FILTERS).toHaveLength(ORDER_STATUSES.length + 1);
    expect(emptyOrders('new')).toContain('Chờ xác nhận');
    expect(emptyOrders('')).toContain('Chưa có đơn hàng');
  });
});
