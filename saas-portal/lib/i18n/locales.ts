/** Ngôn ngữ của Portal (ADR-006). Đây là ngôn ngữ của người dùng Portal; Mini App luôn là tiếng Việt. */
export const LOCALES = ['vi', 'en', 'zh-CN'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'vi';

/** Tên viết bằng chính tiếng đó, để lạc vào tiếng lạ vẫn tìm được đường về. */
export const LOCALE_NAMES: Record<Locale, string> = { vi: 'Tiếng Việt', en: 'English', 'zh-CN': '简体中文' };

export const LOCALE_COOKIE = 'portal.locale';

const isLocale = (v: unknown): v is Locale => (LOCALES as readonly unknown[]).includes(v);

/** Ngôn ngữ đã mở cho người dùng (`PORTAL_LOCALES=vi,en`). Tiếng Việt luôn mở; tên lạ thì bỏ qua. */
export function openLocales(env: string | undefined): Locale[] {
  const wanted = (env ?? '').split(',').map((s) => s.trim());
  return LOCALES.filter((l) => l === DEFAULT_LOCALE || wanted.includes(l));
}

/** Không đoán theo trình duyệt: nhiều chủ tiệm người Việt để máy tiếng Anh. Chỉ theo lựa chọn đã lưu, và chỉ khi ngôn ngữ đó đã mở. */
export function pickLocale(cookie: string | undefined, open: readonly Locale[]): Locale {
  return isLocale(cookie) && open.includes(cookie) ? cookie : DEFAULT_LOCALE;
}

export const localeCookie = (locale: Locale, secure: boolean) =>
  `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${secure ? '; Secure' : ''}`;
