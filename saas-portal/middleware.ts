import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp } from './lib/csp';
import { LOCALE_COOKIE, LOCALE_COOKIE_AGE, localeFromLink, openLocales } from './lib/i18n/locales';

/** Khách bấm từ trang giới thiệu tiếng Anh, Trung: nhớ ngôn ngữ rồi mở lại đúng trang đó với địa chỉ sạch (S567). */
function rememberLocale(req: NextRequest): NextResponse | null {
  if (req.method !== 'GET') return null;
  const link = localeFromLink(req.nextUrl.search, openLocales(process.env.PORTAL_LOCALES));
  if (!link) return null;
  const url = req.nextUrl.clone();
  url.search = link.search;
  const res = NextResponse.redirect(url);
  res.headers.set('cache-control', 'no-store');
  if (link.locale) res.cookies.set(LOCALE_COOKIE, link.locale, { path: '/', maxAge: LOCALE_COOKIE_AGE, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
  return res;
}

/** Gắn CSP có nonce riêng cho mỗi lần tải trang (S26). Next đọc CSP trong request để gắn nonce vào script của nó. */
export function middleware(req: NextRequest) {
  const remembered = rememberLocale(req);
  if (remembered) return remembered;
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp({
    nonce,
    dev: process.env.NODE_ENV !== 'production',
    apiUrl: process.env.PUBLIC_API_URL ?? process.env.API_URL ?? 'http://localhost:4100',
    runtimeUrl: process.env.RUNTIME_URL ?? 'http://localhost:5173',
  });
  const headers = new Headers(req.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set('content-security-policy', csp);
  return res;
}

export const config = {
  // Trang HTML; bỏ qua API proxy, tệp tĩnh và ảnh tối ưu của Next, và lần tải trước (prefetch).
  matcher: [
    {
      source: '/((?!api/|_next/static|_next/image|icon.svg|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
