import type { Locale } from './locales';
import units from '../../messages/units.json';

export const TIME_ZONE = 'Asia/Ho_Chi_Minh';
const TAG = { vi: 'vi-VN', en: 'en-GB', 'zh-CN': 'zh-CN' };
export function createFormat(locale: Locale) {
  const tag = TAG[locale];
  const full = new Intl.DateTimeFormat(tag, {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    minute: '2-digit',
    hour: '2-digit',
  });
  const date = new Intl.DateTimeFormat(tag, { timeZone: TIME_ZONE });
  const numbers = new Intl.NumberFormat(tag);
  const number = (n: number) => numbers.format(n);
  return {
    number,
    time: (s: string) => full.format(new Date(s)),
    day: (ymd: string) => date.format(new Date(ymd + 'T00:00:00+07:00')),
    vnd: (n: number) => number(n) + units.vnd,
  };
}
export type Format = ReturnType<typeof createFormat>;
export const todayVn = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
