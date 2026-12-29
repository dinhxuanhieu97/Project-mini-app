import { localeSuffix, type Locale } from './i18n/locales';

/**
 * Đường dẫn ảnh trong public/shots. nginx cho trình duyệt nhớ 30 ngày mà ảnh chụp lại vẫn giữ tên,
 * nên gắn mã tính từ nội dung ảnh (next.config.mjs) để đổi ảnh là đổi đường dẫn (S360).
 */
export function shotUrl(file: string) {
  const version = process.env.NEXT_PUBLIC_SHOTS_VERSION;
  return version ? `/shots/${file}?v=${version}` : `/shots/${file}`;
}

export const wideShot = (shot: string, locale: Locale) => shotUrl(`${shot}-wide${localeSuffix(locale)}.jpg`);
