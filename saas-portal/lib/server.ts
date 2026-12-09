/** Phần phụ thuộc Next: đọc/ghi cookie phiên. Chỉ chạy ở máy chủ. */
import { NextResponse, type NextRequest } from 'next/server';
import { clientIp, createRefresher, forward, sameOrigin, type ForwardInput, type ForwardResult, type Tokens } from './bff';

export const API_URL = (process.env.API_URL ?? 'http://localhost:4100').replace(/\/$/, '');
const ACCESS = 'saas_at';
const REFRESH = 'saas_rt';
const refresh = createRefresher(API_URL);

const cookie = (maxAge: number) => ({
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/api',
  maxAge,
});

export function setSession(res: NextResponse, t: Tokens) {
  res.cookies.set(ACCESS, t.accessToken, cookie(t.expiresIn));
  res.cookies.set(REFRESH, t.refreshToken, cookie(30 * 24 * 3600));
}

export function clearSession(res: NextResponse) {
  res.cookies.set(ACCESS, '', cookie(0));
  res.cookies.set(REFRESH, '', cookie(0));
}

export const fail = (status: number, code: string, message: string) => NextResponse.json({ code, message }, { status });

export function checkOrigin(req: NextRequest) {
  return sameOrigin(req.method, req.headers.get('origin'), req.headers.get('host'));
}

/** IP trình duyệt (xem clientIp trong bff.ts). */
export const clientIpOf = (req: NextRequest) => clientIp(req.headers.get('x-forwarded-for'));

export function forwardWithSession(req: NextRequest, input: Omit<ForwardInput, 'accessToken' | 'refreshToken' | 'clientIp'>) {
  return forward({ apiUrl: API_URL, refresh }, { ...input, clientIp: clientIpOf(req), accessToken: req.cookies.get(ACCESS)?.value, refreshToken: req.cookies.get(REFRESH)?.value });
}

export function toResponse(r: ForwardResult): NextResponse {
  const res = new NextResponse(r.body, { status: r.status, headers: { 'cache-control': 'no-store' } });
  if (r.contentType) res.headers.set('content-type', r.contentType);
  if (r.tokens) setSession(res, r.tokens);
  if (r.clear) clearSession(res);
  return res;
}
