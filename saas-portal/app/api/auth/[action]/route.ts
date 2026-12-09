import { NextResponse, type NextRequest } from 'next/server';
import { API_URL, checkOrigin, clearSession, clientIpOf, fail, forwardWithSession, setSession } from '../../../../lib/server';

/** Hành động không cần phiên: tên ở Portal → đường ở API. Chỉ đăng nhập, đăng ký trả token (ghi vào cookie). */
const PUBLIC: Record<string, string> = {
  login: 'auth/login',
  register: 'auth/register',
  forgot: 'auth/password/forgot',
  reset: 'auth/password/reset',
  verify: 'auth/email/verify',
  'invite-preview': 'auth/invites/preview',
};

export async function POST(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  if (!checkOrigin(req)) return fail(403, 'BAD_ORIGIN', 'Yêu cầu không hợp lệ');

  if (action === 'logout') {
    await forwardWithSession(req, { method: 'POST', path: 'auth/logout' });
    const res = new NextResponse(null, { status: 204 });
    clearSession(res);
    return res;
  }
  const path = Object.hasOwn(PUBLIC, action) ? PUBLIC[action] : undefined;
  if (!path) return fail(404, 'NOT_FOUND', 'Không tìm thấy');

  const headers: Record<string, string> = { 'content-type': 'application/json', 'user-agent': req.headers.get('user-agent') ?? 'portal' };
  // API giới hạn đăng nhập, đăng ký, gửi thư theo IP trình duyệt, không phải IP máy Portal (T1).
  const ip = clientIpOf(req);
  if (ip) headers['x-forwarded-for'] = ip;
  let upstream: Response;
  try {
    upstream = await fetch(`${API_URL}/v1/${path}`, { method: 'POST', headers, body: await req.text(), cache: 'no-store' });
  } catch {
    return fail(502, 'UPSTREAM', 'Máy chủ đang gặp sự cố, vui lòng thử lại');
  }
  const body = await upstream.json().catch(() => ({}));
  if (!upstream.ok || (action !== 'login' && action !== 'register')) return NextResponse.json(body, { status: upstream.status });

  // Không trả token về trình duyệt.
  const { accessToken, refreshToken, expiresIn, sessionId: _sid, ...safe } = body;
  const res = NextResponse.json(safe, { status: upstream.status });
  setSession(res, { accessToken, refreshToken, expiresIn });
  return res;
}
