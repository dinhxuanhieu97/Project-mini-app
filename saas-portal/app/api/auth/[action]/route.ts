import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_BODY_MAX, readText } from '../../../../lib/body';
import { checkOrigin, clearSession, fail, forwardWithSession, postApi, signedIn, toResponse, upstreamDown } from '../../../../lib/server';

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
  if (!checkOrigin(req)) return fail(req, 403, 'BAD_ORIGIN', 'badOrigin');

  if (action === 'logout') {
    await forwardWithSession(req, { method: 'POST', path: 'auth/logout' });
    const res = new NextResponse(null, { status: 204 });
    clearSession(res);
    return res;
  }
  const path = Object.hasOwn(PUBLIC, action) ? PUBLIC[action] : undefined;
  if (!path) return fail(req, 404, 'NOT_FOUND', 'notFound');

  const body = await readText(req, AUTH_BODY_MAX);
  if (body === null) return fail(req, 413, 'PAYLOAD_TOO_LARGE', 'bodyTooLarge');
  if (action === 'verify') {
    // Đang đăng nhập đúng tài khoản thì xác minh được ngay. Không có phiên (mở thư ở máy khác) thì gọi như khách, API hỏi mật khẩu.
    const r = await forwardWithSession(req, { method: 'POST', path, contentType: 'application/json', body: new TextEncoder().encode(body).buffer });
    if (r.status !== 401) return toResponse(r);
  }
  const r = await postApi(req, path, body);
  if (!r) return upstreamDown(req);
  if (!r.ok || (action !== 'login' && action !== 'register')) return NextResponse.json(r.body, { status: r.status });
  return signedIn(req, r.body, r.status);
}
