import { fill } from './i18n/fill';
import type { Locale } from './i18n/locales';

/** Chép từ BR-060, BR-061, BR-063; `pricing.spec.ts` chặn lệch so với migration của API. */
export const VND_PER_CREDIT = 1000;
export const ADDON_MONTHS = 12;

export const freeQuota = { storage: 200, products: 500, each: 200, branches: 50 };

export const freeLimits = [
  { label: 'Dung lượng ảnh', value: `${freeQuota.storage} MB` },
  { label: 'Sản phẩm', value: String(freeQuota.products) },
  { label: 'Banner, dịch vụ, ưu đãi, tin tức, danh mục', value: `${freeQuota.each} mỗi loại` },
  { label: 'Chi nhánh', value: String(freeQuota.branches) },
];

export const addonNames = { storage: '+{n} GB dung lượng', branch: '+{n} chi nhánh' };

export const addonCatalog = [
  { key: 'storage-5gb', n: 5, credit: 299 },
  { key: 'storage-20gb', n: 20, credit: 449 },
  { key: 'storage-100gb', n: 100, credit: 899 },
  { key: 'branch-1', n: 1, credit: 499 },
  { key: 'branch-5', n: 5, credit: 1499 },
  { key: 'branch-20', n: 20, credit: 4999 },
];

export const addons = addonCatalog.map(({ key, n, credit }) => ({
  key, name: fill(key.startsWith('storage-') ? addonNames.storage : addonNames.branch, { n }), credit,
}));

const unit = { vi: 'đ', en: ' VND', 'zh-CN': ' 越南盾' };

export function vnd(credit: number, locale: Locale = 'vi') {
  return (credit * VND_PER_CREDIT).toLocaleString(locale) + unit[locale];
}
