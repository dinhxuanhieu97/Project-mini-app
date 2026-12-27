import { LOCALE_COOKIE, LOCALE_COOKIE_AGE, localeAfterSignIn, pickLocale } from './i18n/locales';
import { translator } from './i18n/messages';
import { NextRequest, NextResponse } from 'next/server';
import { clientIp, createRefresher, forward, sameOrigin, type Tokens } from './bff';
import { AUTH_BODY_MAX, readBody } from './body';

const apiUrl = (process.env.API_URL ?? 'http://localhost:4100').replace(/\/$/, '');
const access = 'saas_admin_at',
  refresh = 'saas_admin_rt';
// Hai route đăng xuất và proxy phải dùng cùng khóa xoay phiên trong tiến trình Next.
const shared = globalThis as typeof globalThis & { adminRefresh?: ReturnType<typeof createRefresher> };
const deps = { apiUrl, refresh: (shared.adminRefresh ??= createRefresher(apiUrl)) };
const headers = { 'cache-control': 'private, no-store' };
const reply = (status: number, body: object) => NextResponse.json(body, { status, headers });

function session(res: NextResponse, tokens?: Tokens) {
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict' as const,
    path: '/api',
    ...(!tokens && { maxAge: 0 }),
  };
  res.cookies.set(access, tokens?.accessToken ?? '', options);
  res.cookies.set(refresh, tokens?.refreshToken ?? '', options);
  return res;
}
export async function handle(req: NextRequest, path: string) {
  const cookie = req.cookies.get(LOCALE_COOKIE)?.value;
  const locale = pickLocale(cookie);
  const t = translator(locale);
  const unavailable = () => reply(502, { message: t('errors.unavailable') });
  const { method } = req;
  const host = req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.slice(0, -1);
  if (!host || !sameOrigin(method, req.headers.get('origin'), proto + '://' + host))
    return reply(403, { message: t('errors.origin') });
  const ip = clientIp(req.headers.get('x-forwarded-for'));
  const body = await readBody(req, AUTH_BODY_MAX);
  if (!body) return reply(413, { message: t('errors.large') });
  const contentType = 'application/json';
  if (path === 'platform/auth/login') {
    try {
      const r = await fetch(apiUrl + '/v1/' + path, {
        method,
        headers: {
          'content-type': contentType,
          'x-locale': locale,
          'user-agent': req.headers.get('user-agent') ?? '',
          ...(ip && { 'x-forwarded-for': ip }),
        },
        body,
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
      const data = await r.json();
      if (!r.ok)
        return reply(r.status === 401 && data.code === 'OTP_REQUIRED' ? 200 : r.status, {
          code: data.code,
          message: data.message,
        });
      if (!data.accessToken || !data.refreshToken) return unavailable();
      const res = session(reply(200, { ok: true }), data);
      // Chỉ BFF nhận ngôn ngữ tài khoản. Admin không ghi ngược về Portal.
      if (cookie === undefined && data.user?.locale !== undefined) {
        res.cookies.set(LOCALE_COOKIE, localeAfterSignIn(cookie, data.user.locale), {
          path: '/',
          maxAge: LOCALE_COOKIE_AGE,
          sameSite: 'lax',
          secure: proto === 'https',
        });
      }
      return res;
    } catch {
      return unavailable();
    }
  }
  const accessToken = req.cookies.get(access)?.value,
    refreshToken = req.cookies.get(refresh)?.value;
  if (path === 'platform/me' && !accessToken && !refreshToken) return reply(200, { signedOut: true });
  const r = await forward(deps, {
    method,
    path,
    search: method === 'GET' ? req.nextUrl.search : '',
    body,
    contentType,
    locale,
    clientIp: ip,
    accessToken,
    refreshToken,
  });
  const res = new NextResponse(r.body, {
    status: r.status,
    headers: { ...headers, 'content-type': r.contentType ?? contentType },
  });
  if (path === 'platform/auth/logout' && (r.status === 204 || r.clear)) return session(reply(200, { ok: true }));
  if (r.clear) return session(res);
  return r.tokens ? session(res, r.tokens) : res;
}
