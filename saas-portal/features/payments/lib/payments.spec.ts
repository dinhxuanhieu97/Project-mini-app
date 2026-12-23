import { findBank } from '@saas/schema';
import { needsVa, txnActions } from './payments';

describe('Trang Thanh toán', () => {
  it('chỉ hỏi số VA khi ngân hàng có thể cần hoặc đã lưu', () => {
    expect(['BIDV', 'ACB', 'MBBank', 'Techcombank'].map((c) => needsVa(findBank(c)))).toEqual([true, true, false, false]);
    expect(needsVa(findBank('MBBank'), '123456')).toBe(true);
    expect(needsVa(undefined)).toBe(false);
  });

  it('khoản nào chọn đơn được, khoản nào chỉ đánh dấu', () => {
    expect(txnActions({ source: 'bank' })).toBeNull();
    expect(txnActions({ source: 'bank', review: 'UNMATCHED' })).toBe('assign');
    expect(txnActions({ source: 'bank', review: 'OVERPAID' })).toBe('dismiss');
    expect(txnActions({ source: 'zalopay', review: 'ORDER_CLOSED' })).toBe('dismiss');
    expect(txnActions({ source: 'bank', review: 'UNMATCHED', handled: { id: 'x', kind: 'DISMISS', by: 'An', at: '' } })).toBeNull();
  });
});
