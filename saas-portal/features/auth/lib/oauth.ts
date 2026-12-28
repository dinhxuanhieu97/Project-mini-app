/** Phần thuần của đăng nhập Google, Facebook (kiểm thử được). */
import { afterLogin } from '../../templates/lib/templates';
import type { T } from '../../../lib/i18n/messages';

export type Provider = 'google' | 'facebook';
export const PROVIDER_NAME: Record<Provider, string> = { google: 'Google', facebook: 'Facebook' };
export const isProvider = (v: unknown): v is Provider => v === 'google' || v === 'facebook';

/** Cookie giữ lượt đang dở: `login.<mã>` hoặc `link.<mã>` (nối thêm từ trang Cài đặt), để khi lỗi quay về đúng trang. */
export type FlowKind = 'login' | 'link';
export const packFlow = (kind: FlowKind, flow: string) => `${kind}.${flow}`;
export function readFlow(v: string | undefined): { kind: FlowKind; flow: string } | null {
  const m = /^(login|link)\.([A-Za-z0-9_-]{43})$/.exec(v ?? '');
  return m ? { kind: m[1] as FlowKind, flow: m[2]! } : null;
}

/** Trang mở tiếp sau khi nhà cung cấp đưa người dùng quay về. Luôn là đường trong Portal. */
export function landing(kind: FlowKind, r: { ok: boolean; body: Record<string, unknown> } | null): string {
  if (!r?.ok) {
    const code = typeof r?.body.code === 'string' && /^[A-Z_]{1,40}$/.test(r.body.code) ? r.body.code : 'UPSTREAM';
    return `${kind === 'link' ? '/account' : '/login'}?loi=${code}`;
  }
  if (r.body.status === 'session') return afterLogin(typeof r.body.next === 'string' ? r.body.next : null);
  if (r.body.status === 'linked') return `/account?noi=${isProvider(r.body.provider) ? r.body.provider : ''}`;
  return '/login/tiep-tuc';
}

/** Mẫu đã chọn ở Kho mẫu trước khi sang trang đăng nhập. */
export const templateOf = (next: string | null | undefined) => /^\/(?:kho-mau|mau)\/([a-z0-9-]{1,40})\/tao$/.exec(next ?? '')?.[1];

const LOGIN_CODES = ['ACCOUNT_DISABLED', 'OAUTH_EXPIRED', 'OAUTH_FAILED', 'IDENTITY_EXISTS', 'TOO_MANY_REQUESTS', 'UPSTREAM'] as const;
/** Khi nối thêm từ trang Cài đặt, các mã này có câu riêng; mã còn lại dùng câu của đăng nhập. */
const LINK_CODES = ['CANCELLED', 'OAUTH_EXPIRED', 'OAUTH_FAILED', 'IDENTITY_TAKEN', 'IDENTITY_EXISTS'] as const;

/** Câu báo cho `?loi=`. Mã lạ chỉ ra câu chung: không hiện chữ lấy từ địa chỉ trang. */
export function errorText(kind: FlowKind, code: string | null, t: T<'auth'>): string | undefined {
  if (!code || (code === 'CANCELLED' && kind === 'login')) return undefined;
  const link = kind === 'link' && LINK_CODES.find((c) => c === code);
  if (link) return t(`oauth.link.${link}`);
  const login = LOGIN_CODES.find((c) => c === code);
  return login ? t(`oauth.login.${login}`) : t(`oauth.${kind}.OAUTH_FAILED`);
}
