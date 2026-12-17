/** Phần thuần của đăng nhập Google, Facebook (kiểm thử được). */
import { afterLogin } from '../../templates/lib/templates';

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

const MESSAGES: Record<string, string> = {
  OAUTH_EXPIRED: 'Lượt đăng nhập đã hết hạn. Bấm lại nút Google hoặc Facebook để thử lại.',
  OAUTH_FAILED: 'Chưa đăng nhập được bằng cách này. Thử lại, hoặc dùng email và mật khẩu.',
  IDENTITY_EXISTS: 'Tài khoản Portal của bạn đã nối với một tài khoản Google hoặc Facebook khác. Đăng nhập bằng mật khẩu, vào Cài đặt gỡ tài khoản cũ rồi nối lại.',
  TOO_MANY_REQUESTS: 'Bạn thử quá nhiều lần. Chờ 15 phút rồi thử lại.',
  UPSTREAM: 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút.',
};
const LINK_MESSAGES: Record<string, string> = {
  CANCELLED: 'Bạn chưa nối tài khoản nào. Bấm "Nối" để làm lại.',
  OAUTH_EXPIRED: 'Lượt nối đã hết hạn. Bấm "Nối" để làm lại.',
  OAUTH_FAILED: 'Chưa nối được. Bấm "Nối" để thử lại.',
  IDENTITY_TAKEN: 'Tài khoản Google hoặc Facebook này đã nối với một tài khoản Mini App Portal khác.',
  IDENTITY_EXISTS: 'Bạn đã nối một tài khoản khác. Gỡ tài khoản đó trước rồi nối lại.',
};

/** Câu báo cho `?loi=`. Mã lạ chỉ ra câu chung: không hiện chữ lấy từ địa chỉ trang. */
export function errorText(kind: FlowKind, code: string | null): string | undefined {
  if (!code || (code === 'CANCELLED' && kind === 'login')) return undefined;
  const all = kind === 'link' ? { ...MESSAGES, ...LINK_MESSAGES } : MESSAGES;
  return Object.hasOwn(all, code) ? all[code] : all.OAUTH_FAILED;
}
