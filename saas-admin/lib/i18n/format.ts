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
  const now = new Intl.DateTimeFormat(tag, {
    timeZone: TIME_ZONE,
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const date = new Intl.DateTimeFormat(tag, { timeZone: TIME_ZONE });
  const utc = (options: Intl.DateTimeFormatOptions) => {
    const f = new Intl.DateTimeFormat(tag, { timeZone: 'UTC', ...options });
    return (ymd: string) => f.format(new Date(ymd));
  };
  const hours = new Intl.RelativeTimeFormat(tag);
  const numbers = new Intl.NumberFormat(tag);
  const number = (n: number) => numbers.format(n);
  return {
    number,
    time: (s: string) => full.format(new Date(s)),
    /** Mốc đã qua: trong một ngày thì đếm giờ, xa hơn thì ghi ngày. Dưới nửa giờ trả null vì nguồn không chính xác tới phút. */
    ago: (s: string, at = new Date()) => {
      const minutes = (at.getTime() - Date.parse(s)) / 60000;
      if (minutes < 30) return null;
      return minutes < 1440 ? hours.format(-Math.max(1, Math.round(minutes / 60)), 'hour') : date.format(new Date(s));
    },
    /** Dòng ngày giờ ở đầu trang, có thứ như Portal. */
    now: (at: Date) => now.format(at),
    day: (ymd: string) => date.format(new Date(ymd + 'T00:00:00+07:00')),
    /** Cho lịch chọn ngày: `YYYY-MM` thành tên tháng, `YYYY-MM-DD` thành thứ viết tắt và ngày đọc đủ. */
    month: utc({ month: 'long', year: 'numeric' }),
    weekday: utc({ weekday: 'narrow' }),
    longDay: utc({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    vnd: (n: number) => number(n) + units.vnd,
  };
}
export type Format = ReturnType<typeof createFormat>;
export const todayVn = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
