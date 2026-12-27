import { createElement, type ReactNode } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { IntlProvider } from 'use-intl';
import { LOCALES, type Locale } from '../../lib/i18n/locales';
import { createFormat } from '../../lib/i18n/format';
import { Brand } from '../ui/Icon';
import { AccountRow } from './AccountMenu';
import { Foot, Topbar } from './Topbar';

jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }), usePathname: () => '/' }));

const read = (locale: Locale, name: string) =>
  JSON.parse(readFileSync(join(__dirname, '../../messages', locale, name + '.json'), 'utf8'));
const html = (locale: Locale, node: ReactNode) =>
  renderToStaticMarkup(
    createElement(
      IntlProvider,
      {
        locale,
        timeZone: 'Asia/Ho_Chi_Minh',
        messages: { shell: read(locale, 'shell'), common: read(locale, 'common') },
        children: node,
      },
    ),
  );
const me = { name: 'luna Trần', email: 'luna@example.com' };
const bar = (locale: Locale, who = me) =>
  html(locale, createElement(Topbar, { me: who, group: 'shell.money', label: 'shell.topups', open: false, menu: () => {}, logout: () => {} }));

it('logo là dấu sản phẩm, cùng hình với biểu tượng tab', () => {
  const shapes = (s: string) => [...s.matchAll(/<rect ([^>]*?)\/?>/g)].map((m) => m[1]!.trim()).filter((x) => x.startsWith('x='));
  const icon = shapes(readFileSync(join(__dirname, '../../app/icon.svg'), 'utf8'));
  expect(icon).toHaveLength(4);
  expect(shapes(html('vi', createElement(Brand)))).toEqual(icon);
});
it.each(LOCALES)('thanh đầu trang có đường dẫn, không có vai trò: %s', (locale) => {
  const text = bar(locale);
  const { money, topups } = read(locale, 'shell');
  expect(text).toContain(money + ' › ');
  expect(text).toContain(topups);
  expect(text).toContain('>L</span>');
  expect(text).not.toContain(read(locale, 'common').SUPER);
});
it('chưa có tên thì lấy chữ đầu của email', () => {
  expect(bar('vi', { name: ' ', email: 'ops@example.com' })).toContain('>O</span>');
});
it.each(LOCALES)('hàng tài khoản ở thanh bên như Portal; thu gọn chỉ còn chữ cái: %s', (locale) => {
  const row = (compact: boolean) =>
    html(locale, createElement(AccountRow, { me: { ...me, role: 'ADMIN' }, compact, leave: () => {}, logout: () => {} }));
  const role = '>' + read(locale, 'common').ADMIN + '<';
  expect(row(false)).toContain('luna Trần</strong>');
  expect(row(false)).toContain(role);
  expect(row(false)).not.toContain(me.email);
  expect(row(true)).toContain('>L</span>');
  expect(row(true)).not.toContain(role);
});
it.each(LOCALES)('vai trò và múi giờ nằm ở chân trang: %s', (locale) => {
  const text = html(locale, createElement(Foot, { role: 'SUPER' }));
  expect(text).toContain(read(locale, 'common').SUPER);
  expect(text).toContain('UTC+7');
});
it('dòng giờ có thứ, theo giờ Việt Nam ở mọi ngôn ngữ', () => {
  const at = new Date('2026-12-27T18:05:00Z');
  expect(createFormat('vi').now(at)).toMatch(/01:05 Thứ Hai, 28\/12\/2026/);
  expect(createFormat('en').now(at)).toMatch(/Monday.*28\/12\/2026.*01:05/);
  expect(createFormat('zh-CN').now(at)).toMatch(/2026.*星期一.*01:05/);
});
