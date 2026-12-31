/**
 * Lớp trung gian (BFF) giữa trình duyệt và API: trình duyệt không bao giờ thấy token.
 * Mã thuần (không phụ thuộc Next) để kiểm thử được.
 */
import type { RefreshLock } from './refresh-lock';
import { InMemoryLock } from './refresh-lock';
import { translator } from './i18n/messages';
import { DEFAULT_LOCALE, type Locale } from './i18n/locales';
export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  /** Hạn của phiên (giây) do API quyết, theo "Ghi nhớ tài khoản". */
  refreshExpiresIn?: number;
  remember?: boolean;
}

/**
 * Hạn cookie phiên (giây). Không ghi nhớ thì `undefined`: cookie mất khi đóng trình duyệt; API cũng chỉ giữ phiên đó vài giờ,
 * vì có trình duyệt mở lại thẻ cũ kèm cookie cũ.
 */
export function cookieAges(t: Tokens): { access?: number; refresh?: number } {
  if (t.remember === false) return {};
  return { access: t.expiresIn, refresh: t.refreshExpiresIn ?? 7 * 24 * 3600 };
}

/** Phần trả về trình duyệt: bỏ mọi token và mã phiên. */
export function withoutTokens(body: Record<string, unknown>): Record<string, unknown> {
  const { accessToken: _a, refreshToken: _r, expiresIn: _e, refreshExpiresIn: _x, sessionId: _s, remember: _m, ...safe } = body;
  return safe;
}

export class UpstreamError extends Error {}

type Refresher = (refreshToken: string) => Promise<Tokens | null>;

/**
 * API xoay vòng refresh token và thu hồi cả nhóm phiên nếu token cũ bị dùng lại. Nhiều request
 * song song cùng mang cookie cũ phải dùng chung MỘT lần làm mới, kể cả request đến trễ vài giây.
 * Multi-instance: truyền RedisLock để coalesce trên nhiều process (xem S24, refresh-lock.ts).
 * Trả null khi phiên không còn hợp lệ; ném UpstreamError khi API lỗi tạm thời.
 */
export function createRefresher(apiUrl: string, fetchFn: typeof fetch = fetch, ttlMs = 30_000, lock: RefreshLock = new InMemoryLock()): Refresher {
  return (refreshToken) => {
    const hit = lock.get(refreshToken);
    if (hit) return hit;
    const p = (async () => {
      let res: Response;
      try {
        res = await fetchFn(`${apiUrl}/v1/auth/refresh`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
          cache: 'no-store',
        });
      } catch {
        throw new UpstreamError('Không gọi được API');
      }
      if (res.status === 401 || res.status === 400) return null;
      if (!res.ok) throw new UpstreamError(`API lỗi ${res.status}`);
      return (await res.json()) as Tokens;
    })();
    lock.set(refreshToken, p, ttlMs);
    p.catch(() => lock.delete(refreshToken));
    return p;
  };
}

const SEGMENT = /^[A-Za-z0-9_-]{1,64}$/;

/** Đường `auth/*` cần phiên đăng nhập mà trình duyệt được gọi qua proxy. Đăng nhập, làm mới token đi đường riêng. */
const AUTH_PATHS = new Set([
  'auth/me',
  'auth/email/resend',
  'auth/locale',
  'auth/2fa/setup',
  'auth/2fa/enable',
  'auth/2fa/disable',
  'auth/2fa/recovery-codes',
  'auth/invites/accept',
  'auth/identities',
  'auth/identities/remove',
]);

/** Trình duyệt chỉ được đi tới Manage API, /auth/me và gửi lại thư xác minh. Đăng nhập/làm mới do máy chủ Portal tự gọi. */
export function allowedPath(segments: string[], method = 'GET'): boolean {
  if (!segments.length || !segments.every((s) => SEGMENT.test(s))) return false;
  if (segments[0] === 'manage') return segments.length > 1;
  if (segments.length === 2 && segments[0] === 'public' && segments[1] === 'sales-info') return method === 'GET';
  return AUTH_PATHS.has(segments.join('/'));
}

const IP = /^[0-9A-Fa-f:.]{2,45}$/;

/**
 * IP trình duyệt để API giới hạn theo IP (T1). Lấy mục CUỐI của X-Forwarded-For: reverse proxy trước Portal nối IP thật
 * vào cuối, phần khách tự ghi nằm trước. Next tự đặt header này bằng IP kết nối khi chưa có. Production phải đặt Portal
 * sau reverse proxy ghi X-Forwarded-For; mở Portal thẳng ra Internet thì khách tự khai được IP.
 */
export function clientIp(xff: string | null): string | null {
  const last = xff?.split(',').at(-1)?.trim();
  return last && IP.test(last) ? last : null;
}

/** Chống CSRF (cùng với cookie SameSite=Strict): request thay đổi dữ liệu phải đến từ chính Portal. */
export function sameOrigin(method: string, origin: string | null, host: string | null): boolean {
  if (method === 'GET' || method === 'HEAD') return true;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** API dịch câu lỗi và chọn ngôn ngữ thư theo header này. Gửi cả `vi`, để phân biệt với nơi không nói gì (S547). */
export const localeHeader = (locale: Locale | undefined): Record<string, string> => (locale ? { 'x-locale': locale } : {});

export interface ForwardInput {
  method: string;
  /** Đường dẫn sau /v1/, ví dụ "manage/content/service". */
  path: string;
  search?: string;
  body?: ArrayBuffer;
  contentType?: string | null;
  merchantId?: string | null;
  /** IP trình duyệt, gửi sang API qua X-Forwarded-For (xem clientIp). */
  clientIp?: string | null;
  accessToken?: string;
  refreshToken?: string;
  /** Ngôn ngữ của câu lỗi, cả do Portal lẫn do API trả. */
  locale?: Locale;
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

export async function forward(
  deps: { apiUrl: string; refresh: Refresher; fetchFn?: typeof fetch },
  input: ForwardInput,
): Promise<ForwardResult> {
  const fetchFn = deps.fetchFn ?? fetch;
  const t = translator(input.locale ?? DEFAULT_LOCALE, 'errors');
  const expired = () => json(401, { code: 'UNAUTHENTICATED', message: t('signIn') }, { clear: true });
  const call = (accessToken: string) => {
    const headers: Record<string, string> = { authorization: `Bearer ${accessToken}` };
    if (input.contentType) headers['content-type'] = input.contentType;
    if (input.merchantId) headers['x-merchant-id'] = input.merchantId;
    if (input.clientIp) headers['x-forwarded-for'] = input.clientIp;
    Object.assign(headers, localeHeader(input.locale));
    return fetchFn(`${deps.apiUrl}/v1/${input.path}${input.search ?? ''}`, {
      method: input.method,
      headers,
      body: input.method === 'GET' || input.method === 'HEAD' ? undefined : input.body,
      cache: 'no-store',
    });
  };

  // API đã thu hồi token cũ ngay khi làm mới: lệnh sau đó lỗi vẫn phải trả token mới, không thì lần sau mất phiên.
  let tokens: Tokens | undefined;
  try {
    let res = input.accessToken ? await call(input.accessToken) : null;
    if (!res || res.status === 401) {
      if (!input.refreshToken) return expired();
      const next = await deps.refresh(input.refreshToken);
      if (!next) return expired();
      tokens = next;
      res = await call(next.accessToken);
      if (res.status === 401) return expired();
    }
    return {
      status: res.status,
      body: res.status === 204 ? null : await res.arrayBuffer(),
      contentType: res.headers.get('content-type'),
      tokens,
    };
  } catch {
    return json(502, { code: 'UPSTREAM', message: t('upstream') }, { tokens });
  }
}
