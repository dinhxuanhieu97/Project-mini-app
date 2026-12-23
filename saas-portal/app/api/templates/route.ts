import { NextResponse, type NextRequest } from 'next/server';
import { fail } from '../../../lib/server';
import { fetchTemplates } from '../../../features/templates/lib/templates-api';

export const dynamic = 'force-dynamic';

/** Kho mẫu công khai cho màn Đổi mẫu. Proxy chỉ cho trình duyệt gọi Manage API nên mẫu đi đường riêng này. */
export async function GET(req: NextRequest) {
  const templates = await fetchTemplates();
  return templates ? NextResponse.json(templates) : fail(req, 502, 'UPSTREAM', 'templates');
}
