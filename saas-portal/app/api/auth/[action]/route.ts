import { NextResponse, type NextRequest } from 'next/server';
import { checkOrigin, clearSession, fail, forwardWithSession, postApi, signedIn, upstreamDown } from '../../../../lib/server';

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

  const r = await postApi(req, path, await req.text());
  if (!r) return upstreamDown(req);
  if (!r.ok || (action !== 'login' && action !== 'register')) return NextResponse.json(r.body, { status: r.status });
  return signedIn(req, r.body, r.status);
}
