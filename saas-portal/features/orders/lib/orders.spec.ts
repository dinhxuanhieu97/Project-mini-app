import { ORDER_STATUSES } from '@saas/schema';
import { STATUS_FILTERS, emptyOrders, orderActions, orderMoney, orderPlace } from './orders';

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

  it('đơn khách tới lấy không có nút Bắt đầu giao, ghi nơi lấy thay cho địa chỉ', () => {
    expect(orderActions('confirmed').map((a) => a.next)).toContain('shipping');
    expect(orderActions('confirmed', 'pickup').map((a) => a.next)).toEqual(['done', 'cancelled']);
    const customer = { name: 'An', phone: '0912345678' };
    expect(orderPlace({ fulfillment: 'pickup', pickupBranch: { name: 'Quận 1', address: '12 Nguyễn Huệ' }, customer })).toBe('Lấy tại: Quận 1 · 12 Nguyễn Huệ');
    expect(orderPlace({ fulfillment: 'pickup', customer })).toBe('Lấy tại cửa hàng');
    expect(orderPlace({ fulfillment: 'delivery', customer: { ...customer, address: '5 Lê Lợi' } })).toBe('Giao tới: 5 Lê Lợi');
  });

  it('dòng phí giao: có phí, miễn phí, chưa tính; đơn đã xong thì thôi nhắc chưa tính', () => {
    const base = { subtotal: 200000, discount: 0, fulfillment: 'delivery' as const };
    const values = (o: Parameters<typeof orderMoney>[0]) => orderMoney(o).map((r) => `${r.label} ${r.value}`);
    expect(values({ ...base, status: 'new', shippingFee: 15000, total: 215000 })).toEqual(['Tiền hàng 200.000đ', 'Phí giao 15.000đ']);
    expect(values({ ...base, status: 'new', shippingFee: 0, total: 200000 })).toEqual(['Tiền hàng 200.000đ', 'Phí giao Miễn phí']);
    expect(values({ ...base, status: 'new', total: 200000 })).toEqual(['Phí giao chưa tính']);
    expect(values({ ...base, status: 'done', total: 200000 })).toEqual([]);
  });
});
