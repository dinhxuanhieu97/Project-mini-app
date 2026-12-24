/**
 * Mọi số, tiền, ngày giờ của Portal đi qua đây (S377). Giờ luôn là giờ Việt Nam ở mọi ngôn ngữ và mọi máy:
 * quên `timeZone` thì người mở Portal ở múi giờ khác thấy lệch giờ.
 */
import type { Locale } from './locales';

export const TIME_ZONE = 'Asia/Ho_Chi_Minh';
/** en-GB: ngày trước tháng, để 05/12 không bị đọc thành tháng 5. */
const TAG: Record<Locale, string> = { vi: 'vi-VN', en: 'en-GB', 'zh-CN': 'zh-CN' };

type Moment = string | number | Date;

export function createFormat(locale: Locale) {
  const tag = TAG[locale];
  const at = (options: Intl.DateTimeFormatOptions) => {
    const f = new Intl.DateTimeFormat(tag, { timeZone: TIME_ZONE, ...options });
    return (moment: Moment) => f.format(new Date(moment));
  };
  const number = (n: number, options?: Intl.NumberFormatOptions) => n.toLocaleString(tag, options);
  const date = at({ day: 'numeric', month: 'numeric', year: 'numeric' });
  const plainNumber = tag === 'vi-VN';
  const monthShort = at({ month: 'short' });
  const monthLong = at({ month: 'long', year: 'numeric' });
  const dayMonthZh = at({ month: 'numeric', day: 'numeric' });
  const dayMonthYearZh = at({ year: 'numeric', month: 'numeric', day: 'numeric' });
  return {
    /** Dấu phẩy nối hai cụm chữ; tiếng Trung dùng dấu phẩy toàn chiều (S463). */
    comma: locale === 'zh-CN' ? '，' : ', ',
    number,
    vnd: (n: number) => `${number(n)}đ`,
    /** Bậc để viết số tiền ngắn, từ lớn tới nhỏ: tiếng Trung đếm theo ức và vạn, không theo tỷ và triệu (S424). */
    moneySteps: locale === 'zh-CN' ? { large: 1e8, medium: 1e4 } : { large: 1e9, medium: 1e6, small: 1e3 },
    date,
    /** Ngày trên lịch dạng `YYYY-MM-DD`, không kèm giờ (ngày hóa đơn). */
    day: (ymd: string) => date(`${ymd}T00:00:00+07:00`),
    /** Ngày và giờ đủ giây, cho nhật ký và giao dịch. */
    dateTime: at({ day: 'numeric', month: 'numeric', year: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }),
    /** Ngày và giờ tới phút, đủ hai chữ số. */
    dateMinute: at({ hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }),
    dateTimeShort: at({ dateStyle: 'short', timeStyle: 'short' }),
    clock: at({ hour: '2-digit', minute: '2-digit' }),
    /** Dòng ngày giờ ở đầu trang. */
    now: at({ weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
    weekday: at({ weekday: 'long' }),
    /** Giờ hẹn kèm thứ và ngày, không năm. */
    bookingTime: at({ hour: '2-digit', minute: '2-digit', weekday: 'long', day: '2-digit', month: '2-digit' }),
    /** Ngày tháng và giờ, không năm (chuông thông báo). */
    stamp: at({ day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
    /**
     * `YYYY-MM-DD` viết gọn như người bán hàng viết: "22/12", khác năm thì "05/01/2027".
     * vi-VN tự viết ngày tháng không năm bằng dấu gạch nên ghép tay; tiếng Trung viết tháng trước.
     */
    dayMonth: (ymd: string, withYear: boolean) => {
      if (locale === 'zh-CN') return (withYear ? dayMonthYearZh : dayMonthZh)(`${ymd}T00:00:00+07:00`);
      const [y, m, d] = ymd.split('-');
      return withYear ? `${d}/${m}/${y}` : `${d}/${m}`;
    },
    /** Tháng `YYYY-MM` trên trục biểu đồ; tiếng Việt chỉ lấy số, chữ "T" nằm ở bộ chữ. */
    monthShort: (ym: string) => (plainNumber ? String(Number(ym.slice(5))) : monthShort(`${ym}-01T00:00:00+07:00`)),
    monthTitle: (ym: string) => (plainNumber ? `${Number(ym.slice(5))}/${ym.slice(0, 4)}` : monthLong(`${ym}-01T00:00:00+07:00`)),
  };
}
export type Format = ReturnType<typeof createFormat>;

/** Cho hàm thuần chưa chuyển sang đa ngôn ngữ; chuyển rồi thì nhận `Format` làm tham số. */
export const viFormat = createFormat('vi');

/** Hôm nay theo giờ Việt Nam, dạng `YYYY-MM-DD` cho ô chọn ngày. */
export const vnToday = (now: Moment = Date.now()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
