import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp } from './lib/csp';

/** Gắn CSP có nonce riêng cho mỗi lần tải trang (S26). Next đọc CSP trong request để gắn nonce vào script của nó. */
export function middleware(req: NextRequest) {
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
