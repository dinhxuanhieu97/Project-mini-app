/** Biểu mẫu Thông tin cửa hàng. Mã thuần, có test. */
import type { ShopProfile } from '@saas/schema';

export const PROFILE_FIELDS = [
  { name: 'intro', label: 'Giới thiệu', max: 2000, multiline: true, hint: 'Vài dòng về cửa hàng, khách đọc ở trang Giới thiệu' },
  { name: 'phone', label: 'Số điện thoại liên hệ', max: 20, multiline: false, hint: 'Ví dụ: 0901 234 567 hoặc 1900 1234' },
  { name: 'hours', label: 'Giờ mở cửa', max: 120, multiline: false, hint: 'Ví dụ: 9:00–20:00, nghỉ thứ Hai' },
  { name: 'zaloOaId', label: 'Mã Zalo OA', max: 25, multiline: false, hint: 'Dãy số trong trang quản lý Zalo OA. Cần để nút Quan tâm OA và Chat với OA chạy trong Zalo' },
] as const;

export type ProfileForm = Record<(typeof PROFILE_FIELDS)[number]['name'], string>;

export const profileToForm = (p: ShopProfile): ProfileForm => ({ intro: p.intro ?? '', phone: p.phone ?? '', hours: p.hours ?? '', zaloOaId: p.zaloOaId ?? '' });

/** Ô trống thì bỏ trường. Máy chủ vẫn kiểm lại. */
export const profileFromForm = (form: ProfileForm, logoId?: string): ShopProfile => ({
  ...Object.fromEntries(Object.entries(form).flatMap(([k, v]) => (v.trim() ? [[k, v.trim()]] : []))),
  ...(logoId ? { logoId } : {}),
});

export const profileLabels: Record<string, string> = { logoId: 'Logo', ...Object.fromEntries(PROFILE_FIELDS.map((f) => [f.name, f.label])) };
