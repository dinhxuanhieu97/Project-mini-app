'use client';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { IntlProvider, useLocale } from 'use-intl';
import { setPage } from './browser';
import { TIME_ZONE, createFormat } from './format';
import type { Locale } from './locales';
import type { Messages } from './messages';

const OpenLocales = createContext<readonly Locale[]>([]);
/** Các ngôn ngữ người dùng được chọn. Chỉ có tiếng Việt thì nơi dùng ẩn nút đổi. */
export const useOpenLocales = () => useContext(OpenLocales);

export function I18nProvider({ locale, messages, open = [], children }: { locale: Locale; messages: Messages; open?: readonly Locale[]; children?: ReactNode }) {
  setPage(locale, messages);
  return (
    <OpenLocales.Provider value={open}>
      <IntlProvider locale={locale} messages={messages} timeZone={TIME_ZONE}>
        {children}
      </IntlProvider>
    </OpenLocales.Provider>
  );
}

export function useFormat() {
  const locale = useLocale() as Locale;
  return useMemo(() => createFormat(locale), [locale]);
}
