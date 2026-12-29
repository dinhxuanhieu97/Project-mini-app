import type { FeatureLockReason } from '@saas/schema';
import { findComingSoon } from '../../coming-soon/lib/catalog';
import type { UsageSummary } from './usage';

export type LockReason = FeatureLockReason | 'soon';

const pages = ['bookings', 'vouchers', 'feedback', 'dossiers'] as const;
export type FeaturePage = (typeof pages)[number];
export const featurePage = (href: string) => pages.find((page) => href === '/' + page);

/** Chỉ mở lối vào trang để xử lý việc dở, không bật lại quyền tạo mới. */
export function menuLock(href: string, usage?: Pick<UsageSummary, 'features' | 'pending' | 'lockReasons'>): LockReason | undefined {
  if (findComingSoon(href.slice(1))) return 'soon';
  const key = featurePage(href);
  if (!key || usage?.features?.[key] !== false || usage.pending?.includes(key)) return;
  // API cũ chưa trả lý do: không mời mua khi chưa biết chắc.
  return usage.lockReasons?.[key] ?? 'admin';
}
