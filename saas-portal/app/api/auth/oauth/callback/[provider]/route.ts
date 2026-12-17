import { NextResponse, type NextRequest } from 'next/server';
import { isProvider, landing } from '../../../../../../features/auth/lib/oauth';
import { postApi, setSession } from '../../../../../../lib/server';
import type { Tokens } from '../../../../../../lib/bff';
import { clearFlow, flowOf } from '../../flow';

/** Đường tương đối: sau reverse proxy, `req.url` mang tên máy nội bộ, không phải tên miền người dùng đang mở. */
const redirect = (path: string) => new NextResponse(null, { status: 303, headers: { location: path, 'cache-control': 'no-store' } });

/** Google/Facebook đưa người dùng quay về đây. `state` được API đối chiếu với cookie của trình duyệt đã bắt đầu. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  const q = req.nextUrl.searchParams;
  const f = flowOf(req);
  const kind = f?.kind ?? 'login';
  const failed = (code: string) => {
    const res = redirect(landing(kind, { ok: false, body: { code } }));
    clearFlow(res);
    return res;
  };
  if (q.has('error')) return failed(q.get('error') === 'access_denied' ? 'CANCELLED' : 'OAUTH_FAILED');
  if (!f || !isProvider(provider) || !q.get('code') || !q.get('state')) return failed('OAUTH_EXPIRED');

  const r = await postApi(req, 'auth/oauth/callback', JSON.stringify({ provider, flow: f.flow, state: q.get('state'), code: q.get('code') }));
  const res = redirect(landing(kind, r));
  if (r?.ok && r.body.status === 'session') setSession(res, r.body as unknown as Tokens);
  // Còn bước tiếp theo (đặt tên cửa hàng, mật khẩu, mã 2FA) thì giữ cookie cho bước đó.
  if (!r?.ok || r.body.status === 'session' || r.body.status === 'linked') clearFlow(res);
  return res;
}
