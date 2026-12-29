export const LOCALES = ['vi', 'en', 'zh-CN'] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_NAMES: Record<Locale, string> = { vi: 'Tiếng Việt', en: 'English', 'zh-CN': '简体中文' };
export const LOCALE_SHORT: Record<Locale, string> = { vi: 'VI', en: 'EN', 'zh-CN': '中文' };

export const homePath = (locale: Locale) => locale === 'vi' ? '/' : `/${locale}`;
export const localeSuffix = (locale: Locale) => locale === 'vi' ? '' : `-${locale}`;

/** Tiếng Việt luôn mở. Để trống khi chạy dev thì xem được cả ba bản. */
export function openLocales(env: string | undefined, development = process.env.NODE_ENV === 'development'): Locale[] {
  if (!env?.trim() && development) return [...LOCALES];
  const wanted = (env ?? '').split(',').map((s) => s.trim());
  return LOCALES.filter((l) => l === 'vi' || wanted.includes(l));
}

export const webLocales = openLocales(process.env.NEXT_PUBLIC_WEB_LOCALES);
