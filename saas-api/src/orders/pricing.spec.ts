import { sumOrder, type ShippingRule } from './pricing';

const rule = (r: Partial<ShippingRule> = {}): ShippingRule => ({ fee: 15000, freeFrom: null, delivery: true, pickup: true, ...r });
const line = (price: number, quantity = 1) => ({ price, quantity });

describe('sumOrder: bảng tổng tiền', () => {
  // [tên, các món, cách nhận, luật giao hàng, tiền hàng, phí giao (null = chưa tính), tổng]
  const cases: [string, { price: number; quantity: number }[], 'delivery' | 'pickup', ShippingRule | null, number, number | null, number][] = [
    ['cửa hàng chưa cài phí giao', [line(100000, 2)], 'delivery', null, 200000, null, 200000],
    ['phí để trống là báo riêng', [line(100000, 2)], 'delivery', rule({ fee: null }), 200000, null, 200000],
    ['phí 0 là miễn phí', [line(100000, 2)], 'delivery', rule({ fee: 0 }), 200000, 0, 200000],
    ['phí cố định', [line(100000, 2)], 'delivery', rule(), 200000, 15000, 215000],
    ['phí cố định không nhân theo số món', [line(50000, 2), line(25000, 3)], 'delivery', rule(), 175000, 15000, 190000],
    ['thiếu 1đ thì chưa được miễn phí', [line(299999)], 'delivery', rule({ freeFrom: 300000 }), 299999, 15000, 314999],
    ['đúng mốc thì miễn phí', [line(300000)], 'delivery', rule({ freeFrom: 300000 }), 300000, 0, 300000],
    ['quá mốc thì miễn phí', [line(300001)], 'delivery', rule({ freeFrom: 300000 }), 300001, 0, 300001],
    ['tới lấy không tính phí', [line(100000)], 'pickup', rule(), 100000, 0, 100000],
    ['tới lấy khi phí để trống', [line(100000)], 'pickup', rule({ fee: null }), 100000, 0, 100000],
    ['món 0đ vẫn cộng phí', [line(0)], 'delivery', rule(), 0, 15000, 15000],
    ['món 0đ tới lấy', [line(0, 3)], 'pickup', rule(), 0, 0, 0],
    ['mốc miễn phí có mà phí 0', [line(1000)], 'delivery', rule({ fee: 0, freeFrom: 300000 }), 1000, 0, 1000],
    ['đơn lớn nhất vẫn là số nguyên đúng', Array.from({ length: 50 }, () => line(1_000_000_000, 99)), 'delivery', rule(), 4_950_000_000_000, 15000, 4_950_000_015_000],
  ];
  it.each(cases)('%s', (_name, lines, fulfillment, shipping, subtotal, shippingFee, total) => {
    const r = sumOrder(lines, fulfillment, shipping);
    expect(r).toMatchObject({ subtotal, discount: 0, shippingFee, total });
    expect(r.total).toBe(r.subtotal - r.discount + (r.shippingFee ?? 0));
  });

  it('gợi ý mua thêm chỉ khi giao tận nơi, đang mất phí và có mốc miễn phí', () => {
    const hint = (price: number, f: 'delivery' | 'pickup', r: ShippingRule | null) => sumOrder([line(price)], f, r).notices;
    expect(hint(245000, 'delivery', rule({ freeFrom: 300000 }))).toEqual(['Mua thêm 55.000đ để được miễn phí giao']);
    expect(hint(300000, 'delivery', rule({ freeFrom: 300000 }))).toEqual([]);
    expect(hint(245000, 'pickup', rule({ freeFrom: 300000 }))).toEqual([]);
    expect(hint(245000, 'delivery', rule())).toEqual([]);
    expect(hint(245000, 'delivery', rule({ fee: 0, freeFrom: 300000 }))).toEqual([]);
    expect(hint(245000, 'delivery', null)).toEqual([]);
  });
});
