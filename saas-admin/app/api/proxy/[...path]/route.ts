import { type NextRequest } from 'next/server';
import { handle } from '../../../../lib/server';
import { allowedPath } from '../../../../lib/bff';
async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  if (!allowedPath(req.method, path)) return new Response(null, { status: 404 });
  return handle(req, path.join('/'));
}
export { proxy as DELETE, proxy as GET, proxy as PUT, proxy as POST };
