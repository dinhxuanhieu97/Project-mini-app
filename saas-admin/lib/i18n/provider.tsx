'use client';
import { useEffect, useMemo, type ReactNode } from 'react';
import { IntlProvider, useLocale, useTranslations } from 'use-intl';
import { watchFields } from '../field-messages';
import { TIME_ZONE, createFormat } from './format';
import type { Locale } from './locales';
import type { Messages } from './messages';

function FieldMessages() {
  const t = useTranslations();
  useEffect(() => watchFields(document, t), [t]);
  return null;
}
export function I18nProvider({ locale, messages, children }: { locale: Locale; messages: Messages; children: ReactNode }) {
  return (
    <IntlProvider locale={locale} messages={messages} timeZone={TIME_ZONE}>
      <FieldMessages />
      {children}
    </IntlProvider>
  );
}
export function useFormat() {
  const locale = useLocale();
  return useMemo(() => createFormat(locale), [locale]);
}
