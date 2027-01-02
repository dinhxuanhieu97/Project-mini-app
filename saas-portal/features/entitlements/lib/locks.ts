import type { FeatureKey, FeatureLockReason } from '@saas/schema';
import { COMING_SOON, findComingSoon } from '../../coming-soon/lib/catalog';
import type { UsageSummary } from './usage';

export type LockReason = FeatureLockReason | 'addon' | 'soon';

export function featureReason(key: FeatureKey, reason?: FeatureLockReason) {
  if (reason === 'plan' && (key === 'members' || key === 'wallet_gateways')) return 'addon';
  return reason ?? 'admin';
}

const pages = ['bookings', 'vouchers', 'feedback', 'dossiers', 'members'] as const;
export type FeaturePage = (typeof pages)[number];
export const featurePage = (href: string) => pages.find((page) => href === '/' + page);

/** Chỉ mở lối vào trang để xử lý việc dở, không bật lại quyền tạo mới. */
export function menuLock(href: string, usage?: Pick<UsageSummary, 'features' | 'pending' | 'lockReasons'>, isPlatformOwner = false): LockReason | undefined {
  if (href === '/more' || (findComingSoon(href.slice(1)) && !isPlatformOwner)) return 'soon';
  const key = featurePage(href);
  if (!key || usage?.features?.[key] !== false || usage.pending?.includes(key)) return;
  // API cũ chưa trả lý do: không mời mua khi chưa biết chắc.
  return featureReason(key, usage.lockReasons?.[key]);
}

/** Chủ nền tảng được vào các banner đang phát triển; người khác thấy một dòng lộ trình. */
export const advancedPages = (isPlatformOwner: boolean): { slug: string }[] => [
  { slug: 'minichat' }, ...(isPlatformOwner ? COMING_SOON : [{ slug: 'more' }]),
];
