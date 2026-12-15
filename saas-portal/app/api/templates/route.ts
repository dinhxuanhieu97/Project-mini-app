import { NextResponse } from 'next/server';
import { fail } from '../../../lib/server';
import { fetchTemplates } from '../../../features/templates/lib/templates-api';

export const dynamic = 'force-dynamic';

/** Kho mẫu công khai cho màn Đổi mẫu. Proxy chỉ cho trình duyệt gọi Manage API nên mẫu đi đường riêng này. */
export async function GET() {
  const templates = await fetchTemplates();
  return templates ? NextResponse.json(templates) : fail(502, 'UPSTREAM', 'Chưa tải được danh sách mẫu. Kiểm tra mạng rồi thử lại.');
}
