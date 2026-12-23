import type { T } from '../../../lib/i18n/messages';

export interface ShopQuota {
  owned: number;
  /** null = gói không giới hạn số cửa hàng. */
  limit: number | null;
}

/** Thông báo khi tài khoản đã dùng hết suất cửa hàng của gói; null nếu còn chỗ hoặc chưa biết. */
export function shopLimitMessage(q: ShopQuota | undefined, t: T<'templates'>): string | null {
  if (!q || q.limit === null || q.owned < q.limit) return null;
  return t('create.limit', { limit: q.limit, owned: q.owned });
}
