import type { VoucherTerms } from '@saas/schema';
import { sumOrder, tryVoucher, type ShippingRule } from './pricing';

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

describe('mã giảm giá (S195): loại mã × điều kiện', () => {
  const percent = (t: Partial<VoucherTerms> = {}): VoucherTerms => ({ type: 'percent', value: 20, maxDiscount: null, minSubtotal: 0, ...t });
  const amount = (value: number, t: Partial<VoucherTerms> = {}) => percent({ type: 'amount', value, ...t });
  const freeship = (t: Partial<VoucherTerms> = {}) => percent({ type: 'freeship', value: 0, ...t });

  // [tên, tiền hàng, cách nhận, luật giao, mã, giảm, phí giao, tổng, bớt]
  const used: [string, number, 'delivery' | 'pickup', ShippingRule | null, VoucherTerms, number, number | null, number, number][] = [
    ['% có phí giao', 245000, 'delivery', rule(), percent(), 49000, 15000, 211000, 49000],
    ['% chạm trần', 245000, 'delivery', rule(), percent({ maxDiscount: 30000 }), 30000, 15000, 230000, 30000],
    ['% khi tới lấy', 245000, 'pickup', rule(), percent(), 49000, 0, 196000, 49000],
    ['% khi phí báo riêng', 245000, 'delivery', null, percent(), 49000, null, 196000, 49000],
    ['đúng mức đơn tối thiểu', 199000, 'delivery', rule(), percent({ minSubtotal: 199000 }), 39800, 15000, 174200, 39800],
    ['số tiền', 245000, 'delivery', rule(), amount(50000), 50000, 15000, 210000, 50000],
    ['số tiền vượt tiền hàng: chỉ bớt hết tiền hàng, vẫn thu phí giao', 30000, 'delivery', rule(), amount(50000), 30000, 15000, 15000, 30000],
    ['100% khi tới lấy thì tổng 0', 30000, 'pickup', rule(), percent({ value: 100 }), 30000, 0, 0, 30000],
    ['vẫn trên mức miễn phí giao', 400000, 'delivery', rule({ freeFrom: 300000 }), amount(50000), 50000, 0, 350000, 50000],
    ['tụt dưới mức miễn phí giao: bớt ít đi đúng phần phí', 320000, 'delivery', rule({ freeFrom: 300000 }), amount(50000), 50000, 15000, 285000, 35000],
    ['miễn phí giao', 245000, 'delivery', rule(), freeship(), 0, 0, 245000, 15000],
    ['miễn phí giao khi phí báo riêng', 245000, 'delivery', rule({ fee: null }), freeship(), 0, 0, 245000, 0],
  ];
  it.each(used)('dùng được: %s', (_n, price, fulfillment, shipping, voucher, discount, shippingFee, total, saving) => {
    const r = tryVoucher([line(price)], fulfillment, shipping, voucher);
    expect(r).toMatchObject({ saving, sum: { subtotal: price, discount, shippingFee, total } });
    if (!('sum' in r)) throw new Error('phải dùng được');
    expect(r.sum.total).toBe(r.sum.subtotal - r.sum.discount + (r.sum.shippingFee ?? 0));
    expect(r.sum).toEqual(sumOrder([line(price)], fulfillment, shipping, voucher));
  });

  const refused: [string, number, 'delivery' | 'pickup', ShippingRule | null, VoucherTerms, string][] = [
    ['thiếu 1đ', 198999, 'delivery', rule(), percent({ minSubtotal: 199000 }), 'Mua thêm 1đ'],
    ['số tiền, đơn chưa đủ', 100000, 'delivery', rule(), amount(50000, { minSubtotal: 199000 }), 'Mua thêm 99.000đ'],
    ['miễn phí giao, đơn chưa đủ', 100000, 'delivery', rule(), freeship({ minSubtotal: 199000 }), 'Mua thêm 99.000đ'],
    ['miễn phí giao khi tới lấy', 245000, 'pickup', rule(), freeship(), 'Chỉ dùng khi giao tận nơi'],
    ['đơn đã miễn phí giao', 300000, 'delivery', rule({ freeFrom: 300000 }), freeship(), 'Đơn này đã được miễn phí giao'],
    ['cửa hàng luôn miễn phí giao', 100000, 'delivery', rule({ fee: 0 }), freeship(), 'Đơn này đã được miễn phí giao'],
    ['giỏ 0đ', 0, 'delivery', rule(), percent(), 'Đơn này không còn gì để giảm'],
    ['làm tổng không giảm', 310000, 'delivery', rule({ freeFrom: 300000 }), amount(15000), 'Dùng mã này thì mất miễn phí giao, tổng tiền không giảm'],
    ['làm tổng tăng', 300000, 'delivery', rule({ freeFrom: 300000 }), amount(1000), 'Dùng mã này thì mất miễn phí giao, tổng tiền không giảm'],
  ];
  it.each(refused)('chưa dùng được: %s', (_n, price, fulfillment, shipping, voucher, reason) => {
    expect(tryVoucher([line(price)], fulfillment, shipping, voucher)).toEqual({ reason });
  });

  it('gợi ý mua thêm để miễn phí giao so với tiền hàng sau khi giảm', () => {
    expect(sumOrder([line(320000)], 'delivery', rule({ freeFrom: 300000 }), amount(50000)).notices).toEqual(['Mua thêm 30.000đ để được miễn phí giao']);
    expect(sumOrder([line(245000)], 'delivery', rule({ freeFrom: 300000 }), freeship()).notices).toEqual([]);
  });
});
