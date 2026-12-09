import { creditToVnd, creditsFor, formatDelta, parseAmount, shortfall } from './wallet';

describe('ví Credit', () => {
  it('đọc số tiền người dùng gõ', () => {
    expect(parseAmount('500.000')).toBe(500000);
    expect(parseAmount(' 1 000 000đ ')).toBe(1000000);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNaN();
    expect(parseAmount('0')).toBeNaN();
    expect(parseAmount('-5')).toBeNaN();
    expect(parseAmount('150.500')).toBeNaN(); // không phải bội số 1.000đ
  });
  it('quy đổi 1 Credit = 1.000đ', () => {
    expect(creditsFor(500000)).toBe(500);
    expect(creditsFor(150500)).toBe(150);
    expect(creditToVnd(149)).toBe(`${(149000).toLocaleString('vi-VN')}đ`);
  });
  it('định dạng biến động và số còn thiếu', () => {
    expect(formatDelta(300000)).toBe(`+${(300000).toLocaleString('vi-VN')}`);
    expect(formatDelta(-499000)).toBe(`−${(499000).toLocaleString('vi-VN')}`);
    expect(shortfall(101, 149)).toBe(48);
    expect(shortfall(500, 149)).toBe(0);
  });
});
