import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Session } from '../../lib/client';
import { messagesOf } from '../../lib/i18n/messages';
import { I18nProvider } from '../../lib/i18n/provider';
import { BankFields } from './BankAccounts';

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
