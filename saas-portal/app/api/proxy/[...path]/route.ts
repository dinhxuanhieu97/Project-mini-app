import type { NextRequest } from 'next/server';
import { allowedPath } from '../../../../lib/bff';
import { checkOrigin, fail, forwardWithSession, toResponse } from '../../../../lib/server';

const MAX_BODY = 4 * 1024 * 1024;

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  if (!allowedPath(path)) return fail(404, 'NOT_FOUND', 'Không tìm thấy');
  if (!checkOrigin(req)) return fail(403, 'BAD_ORIGIN', 'Yêu cầu không hợp lệ');
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return fail(413, 'FILE_TOO_LARGE', 'Ảnh quá lớn');
  const body = req.method === 'GET' ? undefined : await req.arrayBuffer();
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
