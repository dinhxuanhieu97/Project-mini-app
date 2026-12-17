import type { NextRequest, NextResponse } from 'next/server';
import { packFlow, readFlow, type FlowKind } from '../../../../features/auth/lib/oauth';

const FLOW = 'saas_oauth';

/** Lax, không Strict: Google/Facebook đưa người dùng quay về từ trang khác thì cookie này vẫn phải đi kèm. */
const options = (maxAge: number) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/api/auth/oauth',
  maxAge,
});

export const flowOf = (req: NextRequest) => readFlow(req.cookies.get(FLOW)?.value);
export const setFlow = (res: NextResponse, kind: FlowKind, flow: string) => res.cookies.set(FLOW, packFlow(kind, flow), options(30 * 60));
export const clearFlow = (res: NextResponse) => res.cookies.set(FLOW, '', options(0));
