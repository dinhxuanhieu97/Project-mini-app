import { translator } from '../../../lib/i18n/messages';
import { createFormat } from '../../../lib/i18n/format';
import { creditToVnd, creditsFor, formatCredit, formatDelta, ledgerKind, parseAmount } from './wallet';

const f = createFormat('vi');

describe('ví Credit', () => {
  it('phân biệt nền tảng cộng và trừ với tiền nạp', () => {
    const t = translator('vi', 'wallet');
    const label = (delta: number) => t(`kind.${ledgerKind({ kind: 'adjust', delta })}`);
    expect(label(10)).toBe('Nền tảng cộng Credit');
    expect(label(-10)).toBe('Nền tảng trừ Credit');
    expect(ledgerKind({ kind: 'topup', delta: 10 })).toBe('topup');
  });
  it('đọc số tiền người dùng gõ', () => {
    expect(parseAmount('500.000')).toBe(500000);
    expect(parseAmount('500,000')).toBe(500000);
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
    expect(creditToVnd(149, f)).toBe(`${(149000).toLocaleString('vi-VN')}đ`);
  });
  it('định dạng biến động', () => {
    expect(formatCredit(1499000, f)).toBe('1.499.000 Credit');
    expect(formatCredit(1499, createFormat('en'))).toBe('1,499 Credit');
    expect(formatDelta(300000, f)).toBe(`+${(300000).toLocaleString('vi-VN')}`);
    expect(formatDelta(-499000, f)).toBe(`−${(499000).toLocaleString('vi-VN')}`);
  });
});
