import { alertMessage, type AlertOrder } from './alerts.service';

const order = {
  shopName: 'Tiệm Hoa Mai', shopSlug: 'hoa-mai', code: 'DH-1', createdAt: '2026-12-22T03:00:00.000Z', customerName: 'An', customerPhone: '0912345678',
  subtotal: 200000, discount: 0, total: 200000, fulfillment: 'delivery', paidAmount: 0, paymentMethod: 'cod', status: 'new', items: [],
} as unknown as AlertOrder;
const text = (o: Partial<AlertOrder>) => alertMessage('order_new' as never, { ...order, ...o }, null).text;

describe('thư báo đơn', () => {
  it('ghi phí giao đúng ba trạng thái và tổng khách phải trả', () => {
    expect(text({ shippingFee: 15000, total: 215000 })).toMatch(/Tiền hàng: 200\.000.*\n.*Phí giao: 15\.000.*\n.*Tổng: 215\.000/);
    expect(text({ shippingFee: 0 })).toContain('Phí giao: Miễn phí');
    expect(text({})).toContain('Phí giao: chưa tính');
  });
  it('khách tới lấy thì ghi nơi lấy, không ghi phí giao', () => {
    const t = text({ fulfillment: 'pickup', shippingFee: 0, pickupBranch: { name: 'Quận 1', address: '12 Nguyễn Huệ' } });
    expect(t).toContain('Khách tới lấy: Quận 1 · 12 Nguyễn Huệ');
    expect(t).not.toContain('Phí giao');
  });
});
