import { FEATURES } from '@saas/schema';
import { createElement } from 'react';
import { renderText } from '../../../lib/i18n/testing';
import { COMING_SOON } from '../../coming-soon/lib/catalog';
import { LockDialog } from '../components/FeatureLock';
import { menuLock } from './locks';

describe('khóa tính năng', () => {
  it.each(['bookings', 'vouchers', 'feedback', 'dossiers'] as const)('%s mở khi được bật hoặc còn việc dở', (key) => {
    const href = '/' + key;
    const features = { ...FEATURES, [key]: false };
    expect(menuLock(href, { features: FEATURES })).toBeUndefined();
    expect(menuLock(href, { features, lockReasons: { [key]: 'plan' } })).toBe('plan');
    expect(menuLock(href, { features, lockReasons: { [key]: 'admin' } })).toBe('admin');
    expect(menuLock(href, { features })).toBe('admin');
    expect(menuLock(href, { features, pending: [key] })).toBeUndefined();
  });

  it('khóa cả nhóm sắp ra mắt, giữ các lối vào khác', () => {
    for (const page of COMING_SOON) expect(menuLock('/' + page.slug)).toBe('soon');
    expect(menuLock('/customers', { features: { ...FEATURES, customers_export: false } })).toBeUndefined();
  });

  it.each(['plan', 'admin', 'soon'] as const)('hộp thoại %s chỉ mời mua khi gói thiếu tính năng', (reason) => {
    const html = renderText(createElement(LockDialog, { label: 'Lịch hẹn', reason, close: jest.fn() }));
    expect(html).toContain('Đóng');
    expect(html).toContain({ plan: 'Tính năng này có trong gói nâng cao.', admin: 'liên hệ đội hỗ trợ', soon: 'Sắp ra mắt' }[reason]);
    expect(html.includes('href="/addons"')).toBe(reason === 'plan');
    expect(html.includes('Xem gói')).toBe(reason === 'plan');
  });
});
