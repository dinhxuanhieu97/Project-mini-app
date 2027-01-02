/**
 * Lớp trung gian (BFF) giữa trình duyệt và API: trình duyệt không bao giờ thấy token.
 * Mã thuần (không phụ thuộc Next) để kiểm thử được.
 */
import { pickLocale, type Locale } from './i18n/locales';
import { translator } from './i18n/messages';
import type { RefreshLock } from './refresh-lock';
import { InMemoryLock } from './refresh-lock';
export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}
export class UpstreamError extends Error {}

type Refresher = (refreshToken: string, ip?: string | null, locale?: Locale) => Promise<Tokens | null>;

/**
 * API xoay vòng refresh token và thu hồi cả nhóm phiên nếu token cũ bị dùng lại. Nhiều request
 * song song cùng mang cookie cũ phải dùng chung MỘT lần làm mới, kể cả request đến trễ vài giây.
 * Admin chạy một tiến trình. Nhiều tiến trình cần khóa dùng chung (S24).
 * Trả null khi phiên không còn hợp lệ; ném UpstreamError khi API lỗi tạm thời.
 */
export function createRefresher(
  apiUrl: string,
  fetchFn: typeof fetch = fetch,
  ttlMs = 30_000,
  lock: RefreshLock = new InMemoryLock(),
): Refresher {
  return (refreshToken, ip, locale) => {
    const hit = lock.get(refreshToken);
    if (hit) return hit;
    const p = (async () => {
      let res: Response;
      try {
        res = await fetchFn(`${apiUrl}/v1/auth/refresh`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-locale': pickLocale(locale), ...(ip && { 'x-forwarded-for': ip }) },
          body: JSON.stringify({ refreshToken }),
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
        });
      } catch {
        throw new UpstreamError('API unavailable');
      }
      if (res.status === 401 || res.status === 400) return null;
      if (!res.ok) throw new UpstreamError(`API status ${res.status}`);
      return (await res.json()) as Tokens;
    })();
    lock.set(refreshToken, p, ttlMs);
    p.catch(() => lock.delete(refreshToken));
    return p;
  };
}

/** Lệnh trên tài khoản của chính mình (S538). */
const OWN =
  /^account\/(password|2fa\/(setup|enable|disable|recovery-codes)|sessions\/(revoke-others|[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\/revoke))$/;
// Chỉ mở các cặp phương thức và đường dẫn đã khai. Không cho đi vòng qua đăng nhập.
export function allowedPath(method: string, segments: string[]) {
  if (segments[0] !== 'platform' || segments.some((x) => !/^[a-zA-Z0-9_-]+$/.test(x))) return false;
  const path = segments.slice(1).join('/');
  if (path === 'credit-limits') return method === 'GET' || method === 'PUT';
  if (path === 'bank-accounts/sepay-api') return method === 'PUT' || method === 'DELETE';
  if (segments[1] === 'bank-accounts') {
    if (segments.length === 2) return method === 'GET' || method === 'POST';
    if (segments[2] !== 'env' && !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(segments[2] ?? '')) return false;
    return (method === 'PUT' && segments.length === 3) ||
      (method === 'POST' && segments.length === 4 && segments[3] === 'disable');
  }
  if (segments[1] === 'sales-settings') {
    if (segments.length === 2) return method === 'GET';
    return method === 'PUT' && segments.length === 3 && ['support', 'features', 'addons', 'free-plan'].includes(segments[2]!);
  }
  if (segments[1] === 'miniapps' && segments.length === 2) return method === 'GET';
  if (segments[1] === 'users' || segments[1] === 'shops' || segments[1] === 'miniapps') {
    if (segments[1] !== 'miniapps' && segments.length === 3 && segments[2] === 'search') return method === 'POST';
    if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(segments[2] ?? '')) return false;
    if (segments[1] === 'miniapps')
      return (method === 'GET' && segments.length === 3) || (method === 'PUT' && segments.length === 4 && segments[3] === 'support');
    if (segments[1] === 'shops' && segments.length === 4 && segments[3] === 'ledger') return method === 'GET';
    if (segments[3] === 'features')
      return (method === 'GET' && segments.length === 4) || (method === 'PUT' && segments.length === 5);
    if (method === 'GET')
      return segments.length === 3 || (segments[1] === 'users' && segments.length === 4 && ['notes','history'].includes(segments[3]!));
    if (method !== 'POST' || segments.length !== 4) return false;
    return (segments[1] === 'users'
      ? ['resend-verification','send-password-reset','revoke-sessions','lock','unlock','reset-2fa','delete',
         'notes','rename','request-email','resend-email','cancel-email']
      : ['suspend','resume','credit-adjustments']).includes(segments[3]!);
  }
  if (method === 'GET')
    return (
      ['overview', 'me', 'account/sessions', 'staff', 'security', 'audit', 'topups', 'invoices', 'invoices/summary'].includes(path) ||
      /^wallets\/NAP[A-F0-9]{10}$/.test(path)
    );
  if (method === 'PUT') return path === 'security' || path === 'account';
  if (method !== 'POST') return false;
  if (path === 'staff' || OWN.test(path)) return true;
  if (segments.length !== 4 || !/^[a-f0-9-]{36}$/i.test(segments[2]!)) return false;
  return ['staff/remove', 'topups/assign', 'topups/close', 'invoices/issue', 'invoices/revise'].includes(
    segments[1] + '/' + segments[3],
  );
}
const IP = /^[0-9A-Fa-f:.]{2,45}$/;

/**
 * IP trình duyệt để API giới hạn theo IP (T1). Lấy mục CUỐI của X-Forwarded-For: reverse proxy trước Admin nối IP thật
 * vào cuối, phần khách tự ghi nằm trước. Next tự đặt header này bằng IP kết nối khi chưa có. Production phải đặt Admin
 * sau reverse proxy ghi X-Forwarded-For; mở Admin thẳng ra Internet thì khách tự khai được IP.
 */
export function clientIp(xff: string | null): string | null {
  const last = xff?.split(',').at(-1)?.trim();
  return last && IP.test(last) ? last : null;
}

export function sameOrigin(method: string, origin: string | null, expected: string) {
  return method === 'GET' || method === 'HEAD' || origin === expected;
}

export interface ForwardInput {
  locale?: Locale;
  method: string;
  /** Đường dẫn sau /v1/, ví dụ "platform/me". */
  path: string;
  search?: string;
  body?: ArrayBuffer;
  contentType?: string | null;
  /** IP trình duyệt, gửi sang API qua X-Forwarded-For (xem clientIp). */
  clientIp?: string | null;
  accessToken?: string;
  refreshToken?: string;
}

export interface ForwardResult {
  status: number;
  body: ArrayBuffer | null;
  contentType: string | null;
  /** Có khi vừa làm mới: phải ghi lại cookie. */
  tokens?: Tokens;
  /** Phiên hết hiệu lực: phải xóa cookie. */
  clear?: boolean;
}

const json = (status: number, value: unknown, extra: Partial<ForwardResult> = {}): ForwardResult => ({
  status,
  body: new TextEncoder().encode(JSON.stringify(value)).buffer as ArrayBuffer,
  contentType: 'application/json',
  ...extra,
});

// Chỉ thử lại khi guard đã chặn trước khi thực hiện nghiệp vụ.
async function unauthorized(res: Response) {
  return res.status === 401 && (await res.clone().json()).code === 'UNAUTHENTICATED';
}
export async function forward(
  deps: { apiUrl: string; refresh: Refresher; fetchFn?: typeof fetch },
  input: ForwardInput,
): Promise<ForwardResult> {
  const fetchFn = deps.fetchFn ?? fetch;
  const locale = pickLocale(input.locale);
  const t = translator(locale);
  const expired = () => json(401, { code: 'UNAUTHENTICATED', message: t('errors.signIn') }, { clear: true });
  const call = (accessToken: string) => {
    const headers: Record<string, string> = { 'x-locale': locale, authorization: `Bearer ${accessToken}` };
    if (input.contentType) headers['content-type'] = input.contentType;
    if (input.clientIp) headers['x-forwarded-for'] = input.clientIp;
    return fetchFn(`${deps.apiUrl}/v1/${input.path}${input.search ?? ''}`, {
      method: input.method,
      headers,
      body: input.method === 'GET' || input.method === 'HEAD' ? undefined : input.body,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
  };

  // API đã thu hồi token cũ ngay khi làm mới: lệnh sau đó lỗi vẫn phải trả token mới, không thì lần sau mất phiên.
  let tokens: Tokens | undefined;
  try {
    let res = input.accessToken ? await call(input.accessToken) : null;
    if (!res || (await unauthorized(res))) {
      if (!input.refreshToken) return expired();
      const next = await deps.refresh(input.refreshToken, input.clientIp, locale);
      if (!next) return expired();
      tokens = next;
      res = await call(next.accessToken);
      if (await unauthorized(res)) return expired();
    }
    return {
      status: res.status,
      body: res.status === 204 ? null : await res.arrayBuffer(),
      contentType: res.headers.get('content-type'),
      tokens,
    };
  } catch {
    return json(502, { code: 'UPSTREAM', message: t('errors.upstream') }, { tokens });
  }
}
