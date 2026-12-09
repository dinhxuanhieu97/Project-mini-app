/** Máy chủ Portal đọc Kho mẫu thẳng từ Public API (không cần đăng nhập). */
import { TemplateSlug, type TemplateView } from '@saas/schema';
import { API_URL } from '../../../lib/server';

async function get<T>(path: string): Promise<T | 'missing' | null> {
  try {
    const res = await fetch(`${API_URL}/v1/public/templates${path}`, { cache: 'no-store' });
    if (res.status === 404) return 'missing';
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** null = chưa tải được. */
export async function fetchTemplates(): Promise<TemplateView[] | null> {
  const r = await get<TemplateView[]>('');
  return r === 'missing' ? null : r;
}

export function fetchTemplate(slug: string) {
  return TemplateSlug.safeParse(slug).success ? get<TemplateView>(`/${slug}`) : Promise.resolve('missing' as const);
}
