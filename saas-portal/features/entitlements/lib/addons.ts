import type { Format } from '../../../lib/i18n/format';
import type { T } from '../../../lib/i18n/messages';
import { formatBytes } from './usage';

export interface Addon {
  key: string;
  name: string;
  entitlementKey: string;
  quota: number;
  months: number;
  priceCredit: number;
}

/** "Thêm 5 GB · Hiệu lực 12 tháng" hoặc "Thêm 1 chi nhánh · …". */
export const grantText = (a: Pick<Addon, 'entitlementKey' | 'quota' | 'months'>, t: T<'entitlements'>, f: Format) =>
  t('shop.grant', { amount: a.entitlementKey === 'storage_bytes' ? formatBytes(a.quota, f) : t('shop.branchAmount', { n: a.quota }), months: a.months });

export function groupAddons(list: Addon[], t: T<'entitlements'>): { title: string; items: Addon[] }[] {
  const groups = [
    { title: t('shop.storage'), items: list.filter((a) => a.entitlementKey === 'storage_bytes') },
    { title: t('shop.branches'), items: list.filter((a) => a.entitlementKey === 'items.branch') },
  ];
  return groups.filter((g) => g.items.length > 0);
}
