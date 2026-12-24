import { ORDER_STATUSES } from '@saas/schema';
import { STATUS_FILTERS, emptyOrders, orderActions, orderMoney, orderPlace, paymentBadge } from './orders';
import { createFormat } from '../../../lib/i18n/format';
import { translator } from '../../../lib/i18n/messages';

const t = translator('vi', 'orders');
const f = createFormat('vi');

describe('trang Đơn hàng', () => {
  it('nút đi theo trạng thái; hủy cần hỏi lại; đơn đã xong thì hết nút', () => {
    expect(orderActions('new', t).map((a) => a.label)).toEqual(['Xác nhận đơn', 'Hủy đơn']);
    expect(orderActions('new', t).map((a) => a.confirm)).toEqual([false, true]);
    expect(orderActions('done', t)).toEqual([]);
    expect(orderActions('cancelled', t)).toEqual([]);
    for (const s of ORDER_STATUSES) for (const a of orderActions(s, t)) expect(a.label).toBeTruthy();
  });

  it('nhãn tiền của đơn trả qua ZaloPay nói rõ đang chờ cổng, thiếu bao nhiêu, đủ thì như mọi đơn', () => {
    expect(paymentBadge({ paymentMethod: 'zalopay', paymentStatus: 'unpaid', paidAmount: 0 }, t, f)).toEqual({ tone: 'unpaid', label: 'Chờ trả qua ZaloPay' });
    expect(paymentBadge({ paymentMethod: 'momo', paymentStatus: 'unpaid', paidAmount: 0 }, t, f).label).toBe('Chờ trả qua MoMo');
    expect(paymentBadge({ paymentMethod: 'zalopay', paymentStatus: 'partial', paidAmount: 50000 }, t, f)).toEqual({ tone: 'partial', label: expect.stringContaining('50.000') });
    expect(paymentBadge({ paymentMethod: 'zalopay', paymentStatus: 'paid', paidAmount: 90000 }, t, f)).toEqual(paymentBadge({ paymentMethod: 'bank', paymentStatus: 'paid', paidAmount: 90000 }, t, f));
  });

  it('bộ lọc đủ trạng thái, chữ lúc trống theo bộ lọc', () => {
    expect(STATUS_FILTERS).toHaveLength(ORDER_STATUSES.length + 1);
    expect(emptyOrders('new', t)).toContain('Chờ xác nhận');
    expect(emptyOrders('', t)).toContain('Chưa có đơn hàng');
  });

  it('đơn khách tới lấy không có nút Bắt đầu giao, ghi nơi lấy thay cho địa chỉ', () => {
    expect(orderActions('confirmed', t).map((a) => a.next)).toContain('shipping');
    expect(orderActions('confirmed', t, 'pickup').map((a) => a.next)).toEqual(['done', 'cancelled']);
    const customer = { name: 'An', phone: '0912345678' };
    expect(orderPlace({ fulfillment: 'pickup', pickupBranch: { name: 'Quận 1', address: '12 Nguyễn Huệ' }, customer }, t)).toBe('Lấy tại: Quận 1 · 12 Nguyễn Huệ');
    expect(orderPlace({ fulfillment: 'pickup', customer }, t)).toBe('Lấy tại cửa hàng');
    expect(orderPlace({ fulfillment: 'delivery', customer: { ...customer, address: '5 Lê Lợi' } }, t)).toBe('Giao tới: 5 Lê Lợi');
  });

  it('dòng phí giao: có phí, miễn phí, chưa tính; đơn đã xong thì thôi nhắc chưa tính', () => {
    const base = { subtotal: 200000, discount: 0, fulfillment: 'delivery' as const };
    const values = (o: Parameters<typeof orderMoney>[0]) => orderMoney(o, t, f).map((r) => `${r.label} ${r.value}`);
    expect(values({ ...base, status: 'new', shippingFee: 15000, total: 215000 })).toEqual(['Tiền hàng 200.000đ', 'Phí giao 15.000đ']);
    expect(values({ ...base, status: 'new', shippingFee: 0, total: 200000 })).toEqual(['Tiền hàng 200.000đ', 'Phí giao Miễn phí']);
    expect(values({ ...base, status: 'new', total: 200000 })).toEqual(['Phí giao chưa tính']);
    expect(values({ ...base, status: 'done', total: 200000 })).toEqual([]);
    expect(values({ ...base, status: 'new', shippingFee: 0, discount: 20000, voucherCode: 'LAN20', total: 180000 })).toContain('Giảm giá (LAN20) -20.000đ');
  });
});
