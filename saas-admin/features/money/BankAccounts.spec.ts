import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Session } from '../../lib/client';
import { messagesOf } from '../../lib/i18n/messages';
import { I18nProvider } from '../../lib/i18n/provider';
import { SepayGuide, type PlatformSepayStatus } from './SepayGuide';
import { AutomaticCheck, BankFields, generateKey } from './BankAccounts';

it('thêm tài khoản ngân hàng tách thông tin SePay khỏi thông tin đăng nhập', () => {
  const messages = messagesOf('vi');
  const email = 'admin@example.com';
  const dialog = createElement(ConfirmDialog, {
    title: messages.banks.add, submit: messages.banks.add, level: 3,
    close: jest.fn(), save: jest.fn(), children: createElement(BankFields, {}),
  });
  const children = createElement(Session.Provider, {
    value: {
      me: { id: '1', name: 'Admin', email, role: 'ADMIN', twoFactorEnabled: true, permissions: [], expiresAt: '', absoluteExpiresAt: '' },
      done: jest.fn(), carry: jest.fn(), update: jest.fn(),
    },
  }, dialog);
  const html = renderToStaticMarkup(createElement(I18nProvider, { locale: 'vi', messages, children }));
  const fields = html.match(/<(?:input|select)\b[^>]*>/g) ?? [];
  const field = (name: string) => fields.find((tag) => tag.includes(`name="${name}"`));
  for (const name of ['bankCode', 'accountNumber', 'accountName', 'vaNumber'])
    expect(field(name)).toMatch(/autocomplete="off"/i);
  expect(field('webhookKey')).toMatch(/autocomplete="new-password"/i);
  const username = fields[fields.findIndex((tag) => tag.includes('name="password"')) - 1];
  expect(username).toMatch(/autocomplete="username"/i);
  expect(username).toMatch(/\shidden\b/);
  expect(username).toMatch(/readonly/i);
  expect(username).toContain(`value="${email}"`);
  expect(username).not.toMatch(/\sname=/);
  expect(field('otp')).toMatch(/\brequired\b/);
  expect(html).toContain(messages.common.otpHelp);
});

it('tạo khóa SePay 24 byte, không có ký tự cần mã hóa trong URL', () => {
  const key = generateKey();
  expect(key).toMatch(/^[A-Za-z0-9_-]{32}$/);
  expect(Buffer.from(key, 'base64url')).toHaveLength(24);
  expect(generateKey()).not.toBe(key);
  const messages = messagesOf('vi');
  const children = createElement(BankFields, {});
  const html = renderToStaticMarkup(createElement(I18nProvider, { locale: 'vi', messages, children }));
  expect(html).toContain(messages.banks.generate);
  expect(html).not.toContain(messages.banks.generated);
});

it.each(['vi', 'en', 'zh-CN'] as const)('hướng dẫn SePay theo tình trạng và ngân hàng (%s)', (locale) => {
  const messages = messagesOf(locale);
  const t = messages.banks.guide;
  const webhookUrl = 'https://api.test/v1/public/webhooks/sepay-platform';
  const at = '2026-12-01T00:00:00Z';
  const render = (sepay: PlatformSepayStatus, bankCode = 'MBBank', generated?: string) => {
    const children = createElement(SepayGuide, { hmacReady: !!generated, account: { bankCode, vaNumber: null }, sepay, webhookUrl, generated });
    return renderToStaticMarkup(createElement(I18nProvider, { locale, messages, children }));
  };
  const waiting = render({ state: 'waiting' }, 'BIDV');
  for (const value of [t.waiting, t.va, t.lost, webhookUrl, '<details open', 'Tiền vào', 'Dùng để xác thực thanh toán',
    'Chỉ gửi khi có mã thanh toán', 'Tự động gửi lại khi server trả lỗi', 'aria-live="polite"']) expect(waiting).toContain(value);
  expect(waiting.match(/<li>/g)).toHaveLength(8);
  const ok = { state: 'ok', at } as const;
  expect(render(ok)).not.toContain('<details open');
  const fresh = render(ok, 'MBBank', 'fresh-key');
  expect(fresh).toContain('<details open');
  expect(fresh).toContain('fresh-key');
  expect(fresh).toContain(t.hmac);
  expect(fresh).not.toContain(t.upgrade);
  expect(waiting).toContain(t.upgrade);
  expect(fresh).not.toContain(t.lost);
  const unsupported = render(ok, 'Techcombank');
  expect(unsupported).toContain(t.none);
  expect(unsupported).not.toContain('<ol');
  for (const error of ['NEED_NEW_KEY', 'BAD_KEY', 'BAD_DATA', 'OTHER_ACCOUNT', 'OLD_KEY'] as const) {
    const html = render({ state: 'error', at, error });
    expect(html).toContain(t.error);
    expect(html).toContain(t[error].split('{at}').pop());
    expect(html).toContain('<details open');
  }
});

it.each(['vi', 'en', 'zh-CN'] as const)('tự tìm khoản nạp cần bật xác thực hai lớp (%s)', locale => {
  const messages = messagesOf(locale);
  const children = createElement(AutomaticCheck, { check: { on: false }, disabled: true, reload: jest.fn() });
  const html = renderToStaticMarkup(createElement(I18nProvider, { locale, messages, children }));
  expect(html).toContain(messages.banks.auto.recommended);
  expect(html).toContain(messages.banks.auto.enable);
  expect(html).toMatch(/<button[^>]*disabled/);
});
