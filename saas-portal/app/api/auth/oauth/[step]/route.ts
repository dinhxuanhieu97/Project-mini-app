import { NextResponse, type NextRequest } from 'next/server';
import { checkOrigin, fail, forwardWithSession, postApi, signedIn, toResponse, upstreamDown } from '../../../../../lib/server';
import { clearFlow, flowOf, setFlow } from '../flow';

/** Các bước sau khi Google/Facebook xác nhận. Mã lượt lấy từ cookie HttpOnly, không nhận từ trình duyệt. */
const STEPS = new Set(['pending', 'otp', 'confirm', 'signup']);

/** Đăng nhập Google, Facebook (BR-074): `start` từ trang đăng nhập, `link` từ trang Cài đặt, rồi các bước tiếp theo. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ step: string }> }) {
  const { step } = await ctx.params;
  if (!checkOrigin(req)) return fail(req, 403, 'BAD_ORIGIN', 'badOrigin');

  if (step === 'start') {
    const r = await postApi(req, 'auth/oauth/start', await req.text());
    if (!r) return upstreamDown(req);
    if (!r.ok) return NextResponse.json(r.body, { status: r.status });
    const res = NextResponse.json({ url: r.body.url });
    setFlow(res, 'login', String(r.body.flow));
    return res;
  }

  if (step === 'link') {
    const r = await forwardWithSession(req, { method: 'POST', path: 'auth/oauth/link', body: await req.arrayBuffer(), contentType: 'application/json' });
    if (r.status !== 200 || !r.body) return toResponse(r);
    const { url, flow } = JSON.parse(new TextDecoder().decode(r.body)) as { url: string; flow: string };
    const res = toResponse({ ...r, body: new TextEncoder().encode(JSON.stringify({ url })).buffer as ArrayBuffer });
    setFlow(res, 'link', flow);
    return res;
  }

  if (!STEPS.has(step)) return fail(req, 404, 'NOT_FOUND', 'notFound');
  const f = flowOf(req);
  if (!f) return fail(req, 400, 'OAUTH_EXPIRED', 'oauthExpired');
  const input = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const r = await postApi(req, `auth/oauth/${step}`, JSON.stringify({ ...(input ?? {}), flow: f.flow }));
  if (!r) return upstreamDown(req);
  if (!r.ok || r.body.status !== 'session') return NextResponse.json(r.body, { status: r.status });
  const res = await signedIn(req, r.body, r.status);
  clearFlow(res);
  return res;
}
