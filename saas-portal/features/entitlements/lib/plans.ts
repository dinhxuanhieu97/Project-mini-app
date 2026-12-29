import type { Format } from '../../../lib/i18n/format';
import type { T } from '../../../lib/i18n/messages';
import { expiringSoon, formatAmount, type PlanInfo } from './usage';

/** Gói của cửa hàng (API `manage/plans`). */
export interface PlanOption {
  key: string;
  name: string;
  planKey: string;
  months: number;
  priceCredit: number;
  /** Hạn của gói nếu mua bây giờ; null = mua trước quá xa. */
  newExpiresAt: string | null;
}
export interface PlansView {
  onSale: boolean;
  current: PlanInfo;
  plans: { key: string; name: string; limits: Record<string, number> }[];
  options: PlanOption[];
  overFree: { key: string; label: string; unit: 'bytes' | 'count'; used: number; quota: number }[];
}

/** Chưa mở bán và cửa hàng đang Miễn phí thì không có gì để xem hay bấm. */
export const showPlans = (v: PlansView) => v.onSale || v.current.key !== 'free';

/** Các mức khác nhau giữa những gói đang hiện; mức giống nhau thì không cần đọc. */
export function compareRows(v: PlansView, t: T<'entitlements'>, f: Format): { key: string; label: string; values: string[] }[] {
  if (v.plans.length < 2) return [];
  return (['items.product', 'items.branch', 'storage_bytes'] as const)
    .filter((key) => new Set(v.plans.map((p) => p.limits[key])).size > 1)
    .map((key) => ({
      key,
      label: t(`limit.${key}`),
      values: v.plans.map((p) => formatAmount({ unit: key === 'storage_bytes' ? 'bytes' : 'count' }, p.limits[key] ?? 0, f)),
    }));
}

/** Đang dùng đúng gói này và còn hạn thì là gia hạn: ngày còn lại được giữ. */
export const isExtension = (v: PlansView, o: Pick<PlanOption, 'planKey'>) => v.current.key === o.planKey && !v.current.locked && !!v.current.expiresAt;

/** Cùng mốc nhắc gia hạn với dải báo trong Shell (RENEW_NOTICE_DAYS). */
export function planStatus(plan: PlanInfo, now: Date) {
  if (plan.locked || (plan.expiresAt && new Date(plan.expiresAt) <= now)) return 'expired';
  return expiringSoon(plan, now) ? 'soon' : 'active';
}

/** Số Credit tiết kiệm trên thẻ 24 tháng, chỉ so hai thời hạn của cùng một gói. */
export function planSavings(options: PlanOption[], option: PlanOption) {
  if (option.months !== 24) return null;
  const yearly = options.find((o) => o.planKey === option.planKey && o.months === 12);
  if (!yearly) return null;
  const saving = yearly.priceCredit * 2 - option.priceCredit;
  return saving > 0 ? saving : null;
}
