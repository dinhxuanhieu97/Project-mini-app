'use client';
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { IntlProvider, useLocale, useMessages } from 'use-intl';
import { watchFields } from '../field-messages';
import { setPage } from './browser';
import { TIME_ZONE, createFormat } from './format';
import type { Locale } from './locales';
import type { Messages } from './messages';

const OpenLocales = createContext<readonly Locale[]>([]);
/** Các ngôn ngữ người dùng được chọn. Chỉ có tiếng Việt thì nơi dùng ẩn nút đổi. */
export const useOpenLocales = () => useContext(OpenLocales);

export function I18nProvider({ locale, messages, open = [], children }: { locale: Locale; messages: Messages; open?: readonly Locale[]; children?: ReactNode }) {
  setPage(locale, messages);
  useEffect(() => watchFields(document), []);
  return (
    <OpenLocales.Provider value={open}>
      <IntlProvider locale={locale} messages={messages} timeZone={TIME_ZONE}>
        {children}
      </IntlProvider>
    </OpenLocales.Provider>
  );
}

/** Thêm nhóm chữ mà layout gốc không gửi (xem `page-messages.ts`) cho phần nằm bên trong. */
export function PageMessages({ messages, children }: { messages: Partial<Messages>; children?: ReactNode }) {
  const locale = useLocale();
  const base = useMessages();
  const all = useMemo(() => ({ ...base, ...messages }), [base, messages]);
  return (
    <IntlProvider locale={locale} messages={all} timeZone={TIME_ZONE}>
      {children}
    </IntlProvider>
  );
}

export function useFormat() {
  const locale = useLocale() as Locale;
  return useMemo(() => createFormat(locale), [locale]);
}
