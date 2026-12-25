import { clearableKeys, crashedAgain } from './crash';

describe('khi một màn vẽ lỗi (S484)', () => {
  it('lỗi lại ngay sau khi mở lại mới tính là lặp', () => {
    expect(crashedAgain(null, 1_000_000)).toBe(false);
    expect(crashedAgain('rác', 1_000_000)).toBe(false);
    expect(crashedAgain('900000', 1_000_000)).toBe(true);
    expect(crashedAgain('100000', 1_000_000)).toBe(false);
  });

  it('chỉ xóa giỏ và hồ sơ đã nhớ, giữ mã đơn, lịch, phản ánh', () => {
    expect(clearableKeys(['saas.cart.a', 'saas.lookup.a', 'saas.orders.a', 'saas.bookings.a', 'saas.feedback.a', 'khac'])).toEqual(['saas.cart.a', 'saas.lookup.a']);
  });
});
