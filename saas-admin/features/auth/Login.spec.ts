import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LocalePicker } from '../../components/ui/LocaleSwitch';
import { LOCALES, LOCALE_SHORT } from '../../lib/i18n/locales';
import { messagesOf } from '../../lib/i18n/messages';
import { I18nProvider } from '../../lib/i18n/provider';
import { LoginPage } from './Login';

jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }));

it.each(LOCALES)('đăng nhập dùng nút ngôn ngữ của thanh quản trị cạnh logo, ngoài form (%s)', (locale) => {
  const messages = messagesOf(locale);
  const render = (children: ReactNode) =>
    renderToStaticMarkup(createElement(I18nProvider, { locale, messages, children }));
  const page = render(createElement(LoginPage));
  const header = page.match(/<header\b[^>]*>(.*?)<\/header>/)?.[1];
  const picker = render(createElement(LocalePicker));

  expect(header).toContain('Mini App');
  expect(header).toContain(messages.common.title);
  expect(header).toContain(picker);
  expect(picker).toContain('type="button"');
  expect(picker).toContain('aria-haspopup="menu"');
  expect(picker).toContain(`aria-label="${messages.common.language}: ${messages.common.languages[locale]}"`);
  expect(picker).toContain(LOCALE_SHORT[locale]);
  expect(picker).toContain('<svg');
  expect(page.match(/aria-haspopup="menu"/g)).toHaveLength(1);
  expect(page).not.toContain('aria-pressed=');
  expect(page).toMatch(/<\/header>.*<form\b/);
});

it.each(LOCALES)('đăng nhập có sẵn ba ô, mã 2 lớp ban đầu không bắt buộc (%s)', (locale) => {
  const messages = messagesOf(locale);
  const page = renderToStaticMarkup(createElement(I18nProvider, { locale, messages, children: createElement(LoginPage) }));
  const inputs = page.match(/<input\b[^>]*>/g) ?? [];
  expect(inputs).toHaveLength(3);
  expect(inputs[0]).toContain('name="email"');
  expect(inputs[1]).toContain('name="password"');
  expect(inputs[2]).toContain('name="otp"');
  expect(inputs[2]).toMatch(/autocomplete="one-time-code"/i);
  expect(inputs[2]).not.toMatch(/\brequired\b/);
  expect(page).toContain(messages.auth.otpHelp);
});
