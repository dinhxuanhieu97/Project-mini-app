export const LOCALES = ['vi', 'en', 'zh-CN'] as const;
export type Locale = (typeof LOCALES)[number];
export const LOCALE_SHORT = { vi: 'VI', en: 'EN', 'zh-CN': '中文' };
export const LOCALE_COOKIE = 'admin.locale';
export const LOCALE_COOKIE_AGE = 31_536_000;
export const pickLocale = (value: unknown): Locale => (value === 'en' || value === 'zh-CN' ? value : 'vi');
export const localeAfterSignIn = (cookie: string | undefined, account: unknown) => pickLocale(cookie ?? account);
export const localeCookie = (locale: Locale, secure: boolean) =>
  `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_AGE}; SameSite=Lax${secure ? '; Secure' : ''}`;
