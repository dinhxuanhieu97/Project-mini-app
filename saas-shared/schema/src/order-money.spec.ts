import { moneyLines, nextStatuses } from './order';
import { ShippingInput } from './shipping';

const brief = (o: Parameters<typeof moneyLines>[0]) => moneyLines(o).map((l) => [l.key, l.amount]);

describe('các dòng tiền của đơn', () => {
  it('có phí thì tách tiền hàng; miễn phí vẫn ghi dòng phí 0; chưa tính là null', () => {
    expect(brief({ subtotal: 200000, discount: 0, shippingFee: 15000, total: 215000, fulfillment: 'delivery' })).toEqual([['subtotal', 200000], ['shipping', 15000]]);
    expect(brief({ subtotal: 300000, discount: 0, shippingFee: 0, total: 300000, fulfillment: 'delivery' })).toEqual([['subtotal', 300000], ['shipping', 0]]);
    expect(brief({ subtotal: 300000, discount: 0, total: 300000, fulfillment: 'delivery' })).toEqual([['shipping', null]]);
  });

  it('tới lấy thì không có dòng phí; có giảm giá thì hiện số âm', () => {
    expect(brief({ subtotal: 300000, discount: 0, shippingFee: 0, total: 300000, fulfillment: 'pickup' })).toEqual([]);
    expect(brief({ subtotal: 300000, discount: 20000, shippingFee: 0, total: 280000, fulfillment: 'pickup' })).toEqual([['subtotal', 300000], ['discount', -20000]]);
  });

  it('đơn tới lấy bỏ bước giao hàng', () => {
    expect(nextStatuses({ status: 'confirmed', fulfillment: 'delivery' })).toContain('shipping');
    expect(nextStatuses({ status: 'confirmed', fulfillment: 'pickup' })).not.toContain('shipping');
    expect(nextStatuses({ status: 'confirmed', fulfillment: 'pickup' })).toContain('done');
  });

  it('cài đặt giao hàng: bật ít nhất một cách, mức miễn phí phải đi kèm phí', () => {
    expect(ShippingInput.safeParse({ delivery: false, pickup: false }).success).toBe(false);
    expect(ShippingInput.safeParse({ delivery: true, pickup: false, freeFrom: 1000 }).success).toBe(false);
    expect(ShippingInput.parse({ delivery: true, pickup: true })).toEqual({ delivery: true, pickup: true, fee: null, freeFrom: null });
  });
});
