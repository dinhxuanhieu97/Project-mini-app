import { createElement } from 'react';
import { renderText } from '../../../lib/i18n/testing';
import { messagesOf } from '../../../lib/i18n/messages';
import { AutomaticCheck } from '../components/Payments';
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

it.each(['vi', 'en', 'zh-CN'] as const)('chỉ chủ shop có nút tự tìm khoản sót (%s)', locale => {
  const t = messagesOf(locale).payments.auto;
  const render = (owner: boolean) => renderText(createElement(AutomaticCheck, {
    owner, merchantId: 'shop', reload: jest.fn(), check: { on: true, state: 'error', error: 'BAD_TOKEN' },
  }), locale);
  expect(render(false)).toContain(t.BAD_TOKEN);
  expect(render(false)).not.toContain('<button');
  expect(render(true)).toContain(t.change);
  expect(render(true)).toContain(t.disable);
  const blocked = (serverIps?: string[]) => renderText(createElement(AutomaticCheck, {
    owner: true, merchantId: 'shop', reload: jest.fn(), serverIps, check: { on: true, state: 'error', error: 'IP_BLOCKED' },
  }), locale);
  expect(blocked()).toContain(t.IP_BLOCKED);
  expect(blocked(['192.0.2.1', '2001:db8::1'])).toContain('192.0.2.1, 2001:db8::1');
});
