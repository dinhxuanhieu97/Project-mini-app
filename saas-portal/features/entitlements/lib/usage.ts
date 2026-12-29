import type { FeatureFlags, FeatureKey, FeatureLockReasons } from '@saas/schema';
import type { Format } from '../../../lib/i18n/format';
import type { T } from '../../../lib/i18n/messages';

/** Hiển thị hạn mức của cửa hàng (API `manage/entitlements/summary`). Mã thuần, có test. */

export interface UsageRow {
  key: string;
  label: string;
  unit: 'bytes' | 'count';
  quota: number;
  used: number;
  extra: number;
  extraExpiresAt: string | null;
}
export interface GrantRow {
  key: string;
  label: string;
  unit: 'bytes' | 'count';
  quota: number;
  source: string;
  expiresAt: string | null;
}
export interface PlanInfo {
  key: string;
  name: string;
  /** null = không hết hạn. */
  expiresAt: string | null;
  /** Đã hết hạn: Builder bị khóa mềm. */
  locked: boolean;
}
export interface UsageSummary {
  features?: FeatureFlags;
  pending?: FeatureKey[];
  lockReasons?: FeatureLockReasons;
  plan: PlanInfo;
  limits: UsageRow[];
  grants: GrantRow[];
}

/** Bắt đầu nhắc gia hạn trước ngày hết hạn bao nhiêu ngày. */
export const RENEW_NOTICE_DAYS = 30;
const DAY = 86_400_000;

type Names = T<'entitlements'>;
/** Gói, tiện ích, hạn mức mới thêm ở máy chủ mà Portal chưa có bản dịch thì dùng tên máy chủ trả. */
const named = (t: Names, key: string, fallback: string) => (t.has(key as 'plan.free') ? t(key as 'plan.free') : fallback);
export const planName = (p: Pick<PlanInfo, 'key' | 'name'>, t: Names) => named(t, `plan.${p.key}`, p.name);
export const addonName = (a: { key: string; name: string }, t: Names) => named(t, `addon.${a.key}`, a.name);
export const limitName = (r: { key: string; label: string }, t: Names) => named(t, `limit.${r.key}`, r.label);

/** Nhắc gia hạn hoặc báo khóa mềm; null khi gói không hết hạn hoặc còn xa. */
export function planNotice(plan: PlanInfo, now: Date, t: T<'alerts'>, e: Names, f: Format): { tone: 'error' | 'warn'; text: string } | null {
  if (!plan.expiresAt) return null;
  const name = planName(plan, e);
  if (plan.locked || new Date(plan.expiresAt) <= now) {
    return { tone: 'error', text: t('plan.expired', { name, date: f.date(plan.expiresAt) }) };
  }
  const days = Math.ceil((new Date(plan.expiresAt).getTime() - now.getTime()) / DAY);
  if (days > RENEW_NOTICE_DAYS) return null;
  return { tone: 'warn', text: t('plan.expiring', { name, date: f.date(plan.expiresAt), days }) };
}

/** "Hết hạn 06/12/2027" hoặc "Không hết hạn". */
export const expiryText = (iso: string | null, t: Names, f: Format) => (iso ? t('expiry.until', { date: f.date(iso) }) : t('expiry.never'));

/** Nguồn của quyền lợi: tiện ích đã nhận hay nền tảng cấp. */
export const grantSource = (source: string, t: Names) => t(source.startsWith('addon:') ? 'source.addon' : 'source.platform');

/** Quyền lợi sắp hết hạn trong vòng `RENEW_NOTICE_DAYS` ngày. */
export function expiringSoon(g: Pick<GrantRow, 'expiresAt'>, now: Date): boolean {
  return !!g.expiresAt && new Date(g.expiresAt).getTime() - now.getTime() <= RENEW_NOTICE_DAYS * DAY;
}

export type UsageLevel = 'ok' | 'near' | 'full';

export const NEAR_RATIO = 0.8;

export function level(r: Pick<UsageRow, 'quota' | 'used'>): UsageLevel {
  if (r.quota <= 0 || r.used >= r.quota) return 'full';
  return r.used / r.quota >= NEAR_RATIO ? 'near' : 'ok';
}

/** Phần trăm đã dùng cho thanh tiến độ, giới hạn 0..100. */
export function percent(r: Pick<UsageRow, 'quota' | 'used'>): number {
  if (r.quota <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round((r.used / r.quota) * 100)));
}

export function formatBytes(n: number, f: Format): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 || Number.isInteger(v) ? Math.round(v) : f.number(v, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${units[i]}`;
}

export function formatAmount(r: Pick<UsageRow, 'unit'>, n: number, f: Format): string {
  return r.unit === 'bytes' ? formatBytes(n, f) : f.number(n);
}

export function describe(r: UsageRow, f: Format): string {
  return `${formatAmount(r, r.used, f)} / ${formatAmount(r, r.quota, f)}`;
}

/** Dòng giải thích phần cộng thêm: "Gồm +5 GB đến 03/12/2027" hoặc không hết hạn. */
export function extraNote(r: UsageRow, t: Names, f: Format): string | null {
  if (r.extra <= 0) return null;
  const amount = formatAmount(r, r.extra, f);
  return r.extraExpiresAt ? t('extra.until', { amount, date: f.date(r.extraExpiresAt) }) : t('extra.never', { amount });
}

/** Hạn mức đáng báo trước: đầy hoặc sắp đầy, đầy trước. */
export function attention(rows: UsageRow[]): UsageRow[] {
  const rank = { full: 0, near: 1, ok: 2 } as const;
  return rows.filter((r) => level(r) !== 'ok').sort((a, b) => rank[level(a)] - rank[level(b)] || percent(b) - percent(a));
}
