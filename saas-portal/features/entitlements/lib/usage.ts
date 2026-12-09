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
  plan: PlanInfo;
  limits: UsageRow[];
  grants: GrantRow[];
}

/** Bắt đầu nhắc gia hạn trước ngày hết hạn bao nhiêu ngày. */
export const RENEW_NOTICE_DAYS = 30;
const DAY = 86_400_000;

const date = (iso: string) => new Date(iso).toLocaleDateString('vi-VN');

/** Nhắc gia hạn hoặc báo khóa mềm; null khi gói không hết hạn hoặc còn xa. */
export function planNotice(plan: PlanInfo, now: Date): { tone: 'error' | 'warn'; text: string } | null {
  if (!plan.expiresAt) return null;
  if (plan.locked || new Date(plan.expiresAt) <= now) {
    return { tone: 'error', text: `Gói ${plan.name} đã hết hạn ngày ${date(plan.expiresAt)}. Ứng dụng của khách và đơn hàng vẫn hoạt động, nhưng chưa sửa được giao diện, nội dung, ảnh cho đến khi gia hạn.` };
  }
  const days = Math.ceil((new Date(plan.expiresAt).getTime() - now.getTime()) / DAY);
  if (days > RENEW_NOTICE_DAYS) return null;
  return { tone: 'warn', text: `Gói ${plan.name} hết hạn ngày ${date(plan.expiresAt)} (còn ${days} ngày). Gia hạn để không bị khóa chỉnh sửa.` };
}

/** "Hết hạn 06/12/2027" hoặc "Không hết hạn". */
export const expiryText = (iso: string | null) => (iso ? `Hết hạn ${date(iso)}` : 'Không hết hạn');

/** Nguồn của quyền lợi: tiện ích đã nhận hay nền tảng cấp. */
export const grantSource = (source: string) => (source.startsWith('addon:') ? 'Kho tiện ích' : 'Nền tảng cấp');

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

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 || Number.isInteger(v) ? Math.round(v) : v.toFixed(1).replace('.', ',')} ${units[i]}`;
}

export function formatAmount(r: Pick<UsageRow, 'unit'>, n: number): string {
  return r.unit === 'bytes' ? formatBytes(n) : n.toLocaleString('vi-VN');
}

export function describe(r: UsageRow): string {
  return `${formatAmount(r, r.used)} / ${formatAmount(r, r.quota)}`;
}

/** Dòng giải thích phần cộng thêm: "Gồm +5 GB đến 03/12/2027" hoặc không hết hạn. */
export function extraNote(r: UsageRow): string | null {
  if (r.extra <= 0) return null;
  const until = r.extraExpiresAt ? `đến ${new Date(r.extraExpiresAt).toLocaleDateString('vi-VN')}` : 'không hết hạn';
  return `Gồm +${formatAmount(r, r.extra)} cấp thêm, ${until}.`;
}

/** Hạn mức đáng báo trước: đầy hoặc sắp đầy, đầy trước. */
export function attention(rows: UsageRow[]): UsageRow[] {
  const rank = { full: 0, near: 1, ok: 2 } as const;
  return rows.filter((r) => level(r) !== 'ok').sort((a, b) => rank[level(a)] - rank[level(b)] || percent(b) - percent(a));
}

export const LEVEL_TEXT: Record<UsageLevel, string> = { ok: 'Còn nhiều', near: 'Sắp đầy', full: 'Đã đầy' };
