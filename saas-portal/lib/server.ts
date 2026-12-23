/** Phần phụ thuộc Next: đọc/ghi cookie phiên. Chỉ chạy ở máy chủ. */
import { NextResponse, type NextRequest } from 'next/server';
import { LOCALE_COOKIE, pickLocale } from './i18n/locales';
import { translator, type T } from './i18n/messages';
import { serverLocales } from './i18n/server';
import { clientIp, cookieAges, createRefresher, forward, sameOrigin, type ForwardInput, type ForwardResult, type Tokens, withoutTokens } from './bff';

export const API_URL = (process.env.API_URL ?? 'http://localhost:4100').replace(/\/$/, '');
const ACCESS = 'saas_at';
const REFRESH = 'saas_rt';
const refresh = createRefresher(API_URL);

/** `maxAge` bỏ trống = cookie mất khi đóng trình duyệt. */
const cookie = (maxAge?: number) => ({
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/api',
  maxAge,
});

export function setSession(res: NextResponse, t: Tokens) {
  const age = cookieAges(t);
  res.cookies.set(ACCESS, t.accessToken, cookie(age.access));
  res.cookies.set(REFRESH, t.refreshToken, cookie(age.refresh));
}

export function clearSession(res: NextResponse) {
  res.cookies.set(ACCESS, '', cookie(0));
  res.cookies.set(REFRESH, '', cookie(0));
}

/** Gọi API không cần phiên, kèm IP trình duyệt (API giới hạn theo IP). Trả null khi không gọi được. */
export async function postApi(req: NextRequest, path: string, body: string): Promise<{ status: number; ok: boolean; body: Record<string, unknown> } | null> {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'user-agent': req.headers.get('user-agent') ?? 'portal' };
  const ip = clientIpOf(req);
  if (ip) headers['x-forwarded-for'] = ip;
  try {
    const r = await fetch(`${API_URL}/v1/${path}`, { method: 'POST', headers, body, cache: 'no-store' });
    return { status: r.status, ok: r.ok, body: await r.json().catch(() => ({})) };
  } catch {
    return null;
  }
}

export const upstreamDown = (req: NextRequest) => fail(req, 502, 'UPSTREAM', 'upstream');

/** Đăng nhập xong: token vào cookie, trình duyệt chỉ nhận phần còn lại. */
export function signedIn(body: Record<string, unknown>, status: number): NextResponse {
  const res = NextResponse.json(withoutTokens(body), { status });
  setSession(res, body as unknown as Tokens);
  return res;
}

const localeOf = (req: NextRequest) => pickLocale(req.cookies.get(LOCALE_COOKIE)?.value, serverLocales());

/** Lỗi do chính Portal trả, theo ngôn ngữ người dùng đã chọn. */
export const fail = (req: NextRequest, status: number, code: string, message: Parameters<T<'errors'>>[0]) =>
  NextResponse.json({ code, message: translator(localeOf(req), 'errors')(message) }, { status });

export function checkOrigin(req: NextRequest) {
  return sameOrigin(req.method, req.headers.get('origin'), req.headers.get('host'));
}

/** IP trình duyệt (xem clientIp trong bff.ts). */
export const clientIpOf = (req: NextRequest) => clientIp(req.headers.get('x-forwarded-for'));

export function forwardWithSession(req: NextRequest, input: Omit<ForwardInput, 'accessToken' | 'refreshToken' | 'clientIp' | 'locale'>) {
  return forward({ apiUrl: API_URL, refresh }, { ...input, locale: localeOf(req), clientIp: clientIpOf(req), accessToken: req.cookies.get(ACCESS)?.value, refreshToken: req.cookies.get(REFRESH)?.value });
}

export function toResponse(r: ForwardResult): NextResponse {
  const res = new NextResponse(r.body, { status: r.status, headers: { 'cache-control': 'no-store' } });
  if (r.contentType) res.headers.set('content-type', r.contentType);
  if (r.tokens) setSession(res, r.tokens);
  if (r.clear) clearSession(res);
  return res;
}
