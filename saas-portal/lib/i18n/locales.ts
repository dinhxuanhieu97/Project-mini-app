/** Ngôn ngữ của Portal (ADR-006). Đây là ngôn ngữ của người dùng Portal; Mini App luôn là tiếng Việt. */
export const LOCALES = ['vi', 'en', 'zh-CN'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'vi';

/** Tên viết bằng chính tiếng đó, để lạc vào tiếng lạ vẫn tìm được đường về. */
export const LOCALE_NAMES: Record<Locale, string> = { vi: 'Tiếng Việt', en: 'English', 'zh-CN': '简体中文' };
/** Tên ngắn trên nút ở header. */
export const LOCALE_SHORT: Record<Locale, string> = { vi: 'VI', en: 'EN', 'zh-CN': '中文' };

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

/** Tham số trang giới thiệu gửi kèm liên kết: hai tên miền không chung cookie (S567). */
export const LOCALE_PARAM = 'ngon-ngu';

/**
 * Địa chỉ có `?ngon-ngu=`: trả địa chỉ đã bỏ tham số và ngôn ngữ cần nhớ (chưa mở hoặc lạ thì không có). Không có tham số thì trả `null`.
 * Phải bỏ tham số khỏi địa chỉ, nếu không người dùng đổi sang tiếng khác, trang tải lại rồi lại về tiếng cũ.
 */
export function localeFromLink(search: string, open: readonly Locale[]): { search: string; locale?: Locale } | null {
  const params = new URLSearchParams(search);
  const wanted = params.get(LOCALE_PARAM);
  if (wanted === null) return null;
  params.delete(LOCALE_PARAM);
  const rest = params.toString();
  return { search: rest && `?${rest}`, ...(isLocale(wanted) && open.includes(wanted) ? { locale: wanted } : {}) };
}

/**
 * Đăng nhập xong thì cookie của máy và ngôn ngữ của tài khoản phải khớp. Lựa chọn trên máy này thắng (vừa bấm ở trang
 * đăng nhập); máy chưa chọn gì thì theo tài khoản. Trả nơi cần ghi, rỗng = đã khớp.
 */
export function localeAfterSignIn(cookie: string | undefined, account: unknown, open: readonly Locale[]): { cookie?: Locale; account?: Locale } {
  if (!isLocale(account)) return {};
  if (isLocale(cookie) && open.includes(cookie)) return cookie === account ? {} : { account: cookie };
  return account !== DEFAULT_LOCALE && open.includes(account) ? { cookie: account } : {};
}

export const LOCALE_COOKIE_AGE = 31_536_000;
export const localeCookie = (locale: Locale, secure: boolean) =>
  `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_AGE}; SameSite=Lax${secure ? '; Secure' : ''}`;
