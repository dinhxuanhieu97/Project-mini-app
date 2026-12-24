import { moneyLines } from './order';
import { VoucherInput, voucherDiscount, type VoucherTerms } from './voucher';

const base = { code: 'LAN20', type: 'percent', value: 20, startsAt: '2026-12-14T08:00:00+07:00', endsAt: '2026-12-31T23:59:00+07:00' };
const messages = (over: object) => VoucherInput.safeParse({ ...base, ...over }).error?.issues.map((i) => i.message) ?? [];

describe('biểu mẫu mã giảm giá', () => {
  it('điền tối thiểu là đủ; mã đưa về chữ hoa, bỏ dấu cách', () => {
    expect(VoucherInput.parse({ ...base, code: ' lan 20 ' })).toEqual({
      ...base, code: 'LAN20', name: '', maxDiscount: null, minSubtotal: 0, totalLimit: null, perCustomerLimit: 1, listed: true, style: 'stub',
    });
  });

  it('đổi kiểu giảm thì số của kiểu cũ bị bỏ', () => {
    expect(VoucherInput.parse({ ...base, type: 'freeship', maxDiscount: 5000 })).toMatchObject({ value: 0, maxDiscount: null });
    expect(VoucherInput.parse({ ...base, type: 'amount', value: 30000, maxDiscount: 5000 })).toMatchObject({ value: 30000, maxDiscount: null });
  });

  it('từ chối kèm câu nói rõ', () => {
    for (const code of ['LAN', 'ƯUĐÃI', 'A-B-C', 'A'.repeat(21)]) expect(messages({ code })).toEqual(['Mã gồm 4–20 chữ cái không dấu và số']);
    expect(messages({ value: 0 })).toEqual(['Nhập phần trăm từ 1 tới 100']);
    expect(messages({ value: 101 })).toEqual(['Nhập phần trăm từ 1 tới 100']);
    expect(messages({ type: 'amount', value: 0 })).toEqual(['Nhập số tiền giảm lớn hơn 0']);
    expect(messages({ endsAt: base.startsAt })).toEqual(['Giờ kết thúc phải sau giờ bắt đầu']);
    for (const bad of [{ value: 1.5 }, { totalLimit: 0 }, { perCustomerLimit: 0 }, { perCustomerLimit: 100 }, { minSubtotal: -1 }, { maxDiscount: 0 }, { la: 1 }]) expect(messages(bad)).toHaveLength(1);
  });
});

describe('voucherDiscount', () => {
  const v = (t: Partial<VoucherTerms>): VoucherTerms => ({ type: 'percent', value: 20, maxDiscount: null, minSubtotal: 0, ...t });
  const cases: [string, VoucherTerms, number, number][] = [
    ['theo %', v({}), 245000, 49000],
    ['theo % chạm trần', v({ maxDiscount: 30000 }), 245000, 30000],
    ['số lẻ làm tròn xuống', v({ value: 33 }), 100001, 33000],
    ['100%', v({ value: 100 }), 99999, 99999],
    ['số tiền', v({ type: 'amount', value: 50000 }), 245000, 50000],
    ['số tiền lớn hơn tiền hàng', v({ type: 'amount', value: 50000 }), 30000, 30000],
    ['miễn phí giao', v({ type: 'freeship', value: 0 }), 245000, 0],
    ['giỏ 0đ', v({}), 0, 0],
    ['đơn lớn nhất vẫn đúng', v({ value: 99 }), 4_950_000_000_000, 4_900_500_000_000],
  ];
  it.each(cases)('%s', (_n, terms, subtotal, want) => expect(voucherDiscount(terms, subtotal)).toBe(want));
});

it('dòng tiền ghi mã ở đúng khoản được bớt', () => {
  const o = { subtotal: 200000, fulfillment: 'delivery' as const, voucherCode: 'LAN20' };
  const codes = (m: object) => moneyLines({ ...o, discount: 0, total: 0, ...m }).map((l) => [l.key, l.code]);
  expect(codes({ discount: 40000, shippingFee: 15000 })).toEqual([['subtotal', undefined], ['discount', 'LAN20'], ['shipping', undefined]]);
  expect(codes({ shippingFee: 0 })).toEqual([['subtotal', undefined], ['shipping', 'LAN20']]);
});
