/** Biểu mẫu Thông tin cửa hàng. Mã thuần, có test. */
import type { ShopProfile, ShopProfileInput } from '@saas/schema';
import type { T } from '../../../lib/i18n/messages';

/** Tên ô và ví dụ ở `messages/<ngôn ngữ>/profile.json`, khóa `field.<tên ô>`. */
export const PROFILE_FIELDS = [
  { name: 'intro', max: 2000, multiline: true },
  { name: 'phone', max: 20, multiline: false },
  { name: 'hours', max: 120, multiline: false },
  { name: 'zaloOaId', max: 25, multiline: false, link: 'https://oa.zalo.me/manage/oa' },
] as const;

export type ProfileForm = Record<(typeof PROFILE_FIELDS)[number]['name'], string>;

export const profileToForm = (p: ShopProfile): ProfileForm => ({ intro: p.intro ?? '', phone: p.phone ?? '', hours: p.hours ?? '', zaloOaId: p.zaloOaId ?? '' });

/** Ô trống thì bỏ trường. Máy chủ vẫn kiểm lại. */
export const profileFromForm = (form: ProfileForm, logoId?: string, contactOnly = false): ShopProfile => ({
  ...Object.fromEntries(Object.entries(form).flatMap(([k, v]) => (v.trim() ? [[k, v.trim()]] : []))),
  ...(logoId ? { logoId } : {}),
  ...(contactOnly ? { contactOnly } : {}),
});

/** Chỉ gửi tên khi đã đổi, để lưu hồ sơ không ghi đè tên vừa được người khác sửa. */
export const withShopName = (profile: ShopProfile, name: string, current: string): ShopProfileInput =>
  name.trim() && name.trim() !== current ? { ...profile, shopName: name.trim() } : profile;

export const profileLabels = (t: T<'profile'>): Record<string, string> => ({
  shopName: t('shopName'),
  logoId: t('logo'),
  ...Object.fromEntries(PROFILE_FIELDS.map((f) => [f.name, t(`field.${f.name}.label`)])),
});
