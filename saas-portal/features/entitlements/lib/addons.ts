import { formatBytes } from './usage';

export interface Addon {
  key: string;
  name: string;
  entitlementKey: string;
  quota: number;
  months: number;
  priceCredit: number;
}

export const formatCredit = (n: number) => `${n.toLocaleString('vi-VN')} Credit`;

/** "5 GB" hoặc "1 chi nhánh": phần được cộng thêm. */
export function grantText(a: Pick<Addon, 'entitlementKey' | 'quota'>): string {
  return a.entitlementKey === 'storage_bytes' ? formatBytes(a.quota) : `${a.quota.toLocaleString('vi-VN')} chi nhánh`;
}

export const validityText = (a: Pick<Addon, 'months'>) => `Hiệu lực ${a.months} tháng`;

export function groupAddons(list: Addon[]): { title: string; items: Addon[] }[] {
  const groups = [
    { title: 'Dung lượng ảnh', items: list.filter((a) => a.entitlementKey === 'storage_bytes') },
    { title: 'Chi nhánh', items: list.filter((a) => a.entitlementKey === 'items.branch') },
  ];
  return groups.filter((g) => g.items.length > 0);
}
