/** Biểu mẫu Thông tin cửa hàng. Mã thuần, có test. */
import type { ShopProfile, ShopProfileInput } from '@saas/schema';

export const PROFILE_FIELDS = [
  { name: 'intro', label: 'Giới thiệu', max: 2000, multiline: true, placeholder: 'Vài dòng về cửa hàng, khách đọc ở trang Giới thiệu' },
  { name: 'phone', label: 'Số điện thoại liên hệ', max: 20, multiline: false, placeholder: 'Ví dụ: 0901 234 567 hoặc 1900 1234' },
  { name: 'hours', label: 'Giờ mở cửa', max: 120, multiline: false, placeholder: 'Ví dụ: 9:00–20:00, nghỉ thứ Hai' },
  { name: 'zaloOaId', label: 'Mã Zalo OA', max: 25, multiline: false, placeholder: 'Dãy số, lấy ở trang quản lý OA', link: { href: 'https://oa.zalo.me/manage/oa', text: 'Mở trang quản lý Zalo OA để lấy mã' } },
] as const;

export type ProfileForm = Record<(typeof PROFILE_FIELDS)[number]['name'], string>;

export const profileToForm = (p: ShopProfile): ProfileForm => ({ intro: p.intro ?? '', phone: p.phone ?? '', hours: p.hours ?? '', zaloOaId: p.zaloOaId ?? '' });

/** Ô trống thì bỏ trường. Máy chủ vẫn kiểm lại. */
export const profileFromForm = (form: ProfileForm, logoId?: string): ShopProfile => ({
  ...Object.fromEntries(Object.entries(form).flatMap(([k, v]) => (v.trim() ? [[k, v.trim()]] : []))),
  ...(logoId ? { logoId } : {}),
});

/** Chỉ gửi tên khi đã đổi, để lưu hồ sơ không ghi đè tên vừa được người khác sửa. */
export const withShopName = (profile: ShopProfile, name: string, current: string): ShopProfileInput =>
  name.trim() && name.trim() !== current ? { ...profile, shopName: name.trim() } : profile;

export const profileLabels: Record<string, string> = { shopName: 'Tên cửa hàng', logoId: 'Logo', ...Object.fromEntries(PROFILE_FIELDS.map((f) => [f.name, f.label])) };
