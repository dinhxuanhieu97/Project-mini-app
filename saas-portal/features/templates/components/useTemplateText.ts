'use client';
import type { TemplateView } from '@saas/schema';
import { useCallback } from 'react';
import { useLocale, useTranslations } from 'use-intl';
import type { Locale } from '../../../lib/i18n/locales';
import { templateText } from '../lib/templates';

/** Tên, ngành, mô tả của mẫu theo ngôn ngữ đang dùng. */
export function useTemplateText() {
  const t = useTranslations('templates');
  const locale = useLocale() as Locale;
  return useCallback((template: TemplateView) => templateText(template, locale, t), [locale, t]);
}
