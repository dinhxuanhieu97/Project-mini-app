/** Phần phụ thuộc Next: đọc ngôn ngữ đã chọn ở server component. */
import { cookies } from 'next/headers';
import { LOCALE_COOKIE, openLocales, pickLocale, type Locale } from './locales';

/** Đọc lúc chạy: mở thêm ngôn ngữ chỉ cần đổi biến môi trường và khởi động lại. */
export const serverLocales = () => openLocales(process.env.PORTAL_LOCALES);

export async function getLocale(): Promise<Locale> {
  return pickLocale((await cookies()).get(LOCALE_COOKIE)?.value, serverLocales());
}
