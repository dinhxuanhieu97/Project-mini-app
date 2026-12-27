import { type NextRequest } from 'next/server';
import { handle } from '../../../../lib/server';
export async function POST(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  if (action !== 'login' && action !== 'logout') return new Response(null, { status: 404 });
  return handle(req, 'platform/auth/' + action);
}
