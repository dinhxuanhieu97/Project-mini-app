/** Chữ cho `global-error.tsx`: lúc đó khung gốc đã hỏng, không còn nhà cung cấp chữ của trang (S483). */
import en from '../messages/en/common.json';
import vi from '../messages/vi/common.json';
import zh from '../messages/zh-CN/common.json';
import { LOCALES, LOCALE_COOKIE, pickLocale } from './i18n/locales';

const COMMON = { vi, en, 'zh-CN': zh };

export function crashText(cookies: string) {
  const saved = cookies.split('; ').find((c) => c.startsWith(`${LOCALE_COOKIE}=`))?.slice(LOCALE_COOKIE.length + 1);
  const locale = pickLocale(saved, LOCALES);
  return { locale, ...COMMON[locale].crash, retry: COMMON[locale].retry };
}
