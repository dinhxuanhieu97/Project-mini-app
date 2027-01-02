import { FEATURES } from '@saas/schema';
import { createElement } from 'react';
import { renderText } from '../../../lib/i18n/testing';
import { COMING_SOON } from '../../coming-soon/lib/catalog';
import { LockDialog, LockNotice } from '../components/FeatureLock';
import { advancedPages, featureReason, menuLock } from './locks';
import { contactLinksOf, featurePriceOf, safeZaloUrl } from './sales-info';

describe('khóa tính năng', () => {
  it.each(['bookings', 'vouchers', 'feedback', 'dossiers', 'members'] as const)('%s mở khi được bật hoặc còn việc dở', (key) => {
    const href = '/' + key;
    const features = { ...FEATURES, [key]: false };
    expect(menuLock(href, { features: FEATURES })).toBeUndefined();
    expect(menuLock(href, { features, lockReasons: { [key]: 'plan' } })).toBe(key === 'members' ? 'addon' : 'plan');
    expect(menuLock(href, { features, lockReasons: { [key]: 'admin' } })).toBe('admin');
    expect(menuLock(href, { features })).toBe('admin');
    expect(menuLock(href, { features, pending: [key] })).toBeUndefined();
  });

  it.each(['members', 'wallet_gateways'] as const)('%s bán riêng, chỉ hướng dẫn liên hệ hỗ trợ', (key) => {
    expect(featureReason(key, 'admin')).toBe('admin');
    const reason = featureReason(key, 'plan');
    for (const [locale, text] of [['vi', 'bán riêng'], ['en', 'sold separately'], ['zh-CN', '单独购买']] as const) {
      const html = renderText(createElement(LockDialog, { label: key, reason, salesInfo: null, close: jest.fn() }), locale);
      expect(html).toContain(text);
      expect(html).not.toContain('/addons');
    }
  });

  it('khóa cả nhóm sắp ra mắt, giữ các lối vào khác', () => {
    for (const page of COMING_SOON) expect(menuLock('/' + page.slug)).toBe('soon');
    expect(menuLock('/customers', { features: { ...FEATURES, customers_export: false } })).toBeUndefined();
  });

  it.each(['plan', 'admin', 'soon'] as const)('hộp thoại %s chỉ mời mua khi gói thiếu tính năng', (reason) => {
    const html = renderText(createElement(LockDialog, { label: 'Lịch hẹn', reason, salesInfo: null, close: jest.fn() }));
    expect(html).toContain('Đóng');
    expect(html).toContain({ plan: 'Tính năng này có trong gói nâng cao.', admin: 'liên hệ đội hỗ trợ', soon: 'Sắp ra mắt' }[reason]);
    expect(html.includes('href="/addons"')).toBe(reason === 'plan');
    expect(html.includes('Xem gói')).toBe(reason === 'plan');
  });

  it('hiện giá và nút liên hệ cho addon, chỉ nút liên hệ cho admin, giữ nguyên khi không có liên hệ', () => {
    const salesInfo = {
      support: { hotline: '0912 345 678', zalo: '0988777666', email: 'hotro@example.com' },
      discount24: 10,
      features: { members: { priceCredit: 600, months: 12 } },
    };
    const addonHtml = renderText(createElement(LockDialog, { label: 'Thành viên', reason: 'addon', featureKey: 'members', salesInfo, close: jest.fn() }));
    expect(addonHtml).toContain('600.000đ mỗi 12 tháng');
    expect(addonHtml).toContain('href="tel:0912345678"');
    expect(addonHtml).toContain('Gọi hỗ trợ');
    expect(addonHtml).toContain('href="https://zalo.me/0988777666"');
    expect(addonHtml).toContain('rel="noopener noreferrer"');
    expect(addonHtml).toContain('href="mailto:hotro@example.com"');

    const adminHtml = renderText(createElement(LockDialog, { label: 'Thành viên', reason: 'admin', featureKey: 'members', salesInfo, close: jest.fn() }));
    expect(adminHtml).not.toContain('600.000đ');
    expect(adminHtml).toContain('href="tel:0912345678"');
    expect(adminHtml).toContain('href="https://zalo.me/0988777666"');

    const noticeHtml = renderText(createElement(LockNotice, { reason: 'addon', featureKey: 'members', salesInfo, children: 'Chưa mời được.' }));
    expect(noticeHtml).toContain('600.000đ mỗi 12 tháng');
    expect(noticeHtml).toContain('href="tel:0912345678"');

    const emptyHtml = renderText(createElement(LockDialog, { label: 'Thành viên', reason: 'addon', featureKey: 'members', salesInfo: null, close: jest.fn() }));
    expect(emptyHtml).not.toContain('tel:');
    expect(emptyHtml).not.toContain('zalo.me');
    expect(emptyHtml).not.toContain('mailto:');
    expect(emptyHtml).toContain('bán riêng');
  });

  it('bỏ link Zalo lạ và chỉ nhận https://zalo.me/ hoặc https://oa.zalo.me/', () => {
    expect(safeZaloUrl('0912 345 678')).toBe('https://zalo.me/0912345678');
    expect(safeZaloUrl('https://zalo.me/shopabc')).toBe('https://zalo.me/shopabc');
    expect(safeZaloUrl('https://oa.zalo.me/12345')).toBe('https://oa.zalo.me/12345');
    for (const bad of ['http://zalo.me/abc', 'https://evil.com/zalo.me', 'https://zalo.me.evil.com/x', 'javascript:alert(1)', 'abc']) {
      expect(safeZaloUrl(bad)).toBeNull();
    }
    const links = contactLinksOf({ support: { zalo: 'https://evil.com/phish' } });
    expect(links.zalo).toBeNull();
    expect(featurePriceOf({ features: { members: { priceCredit: 600, months: 12 } } }, 'members', 'vi')).toEqual({ price: '600.000đ', months: 12 });
  });
});

it('S620 chỉ chủ nền tảng thấy đủ mục nâng cao và mở banner đang phát triển', () => {
  expect(advancedPages(false).map(p => p.slug)).toEqual(['minichat', 'more']);
  expect(advancedPages(true).map(p => p.slug)).toEqual(['minichat', ...COMING_SOON.map(p => p.slug)]);
  for (const p of COMING_SOON) expect(menuLock('/' + p.slug, undefined, true)).toBeUndefined();
  expect(menuLock('/more', undefined, false)).toBe('soon');
  expect(menuLock('/minichat')).toBeUndefined();
  expect(menuLock('/members', { features: { ...FEATURES, members: false } }, true)).toBe('admin');
});
