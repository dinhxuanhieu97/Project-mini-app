import type { NextRequest } from 'next/server';
import { allowedPath } from '../../../../lib/bff';
import { PROXY_BODY_MAX, readBody } from '../../../../lib/body';
import { checkOrigin, fail, forwardWithSession, toResponse } from '../../../../lib/server';

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  if (!allowedPath(path, req.method)) return fail(req, 404, 'NOT_FOUND', 'notFound');
  if (!checkOrigin(req)) return fail(req, 403, 'BAD_ORIGIN', 'badOrigin');
  const body = req.method === 'GET' ? undefined : await readBody(req, PROXY_BODY_MAX);
  if (body === null) return fail(req, 413, 'FILE_TOO_LARGE', 'imageTooLarge');
  return toResponse(
    await forwardWithSession(req, {
      method: req.method,
      path: path.join('/'),
      search: req.nextUrl.search,
      body,
      contentType: req.headers.get('content-type'),
      merchantId: req.headers.get('x-merchant-id'),
    }),
  );
}

export { handle as DELETE, handle as GET, handle as POST, handle as PUT };
