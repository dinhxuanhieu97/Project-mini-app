import { PublicPost } from '@saas/schema';
import { formatDate } from './content';

export type PostResult = { ok: true; post: Omit<PublicPost, 'publishedAt'> & { date: string } } | { ok: false; reason: 'gone' | 'error' };

export async function loadPost(apiUrl: string, merchantId: string, id: string, fetchFn: typeof fetch = fetch): Promise<PostResult> {
  try {
    const url = `${apiUrl.replace(/\/$/, '')}/v1/public/posts/${encodeURIComponent(id)}?merchantId=${encodeURIComponent(merchantId)}`;
    const res = await fetchFn(url, { headers: { accept: 'application/json' } });
    if (res.status === 404) return { ok: false, reason: 'gone' };
    if (!res.ok) return { ok: false, reason: 'error' };
    const parsed = PublicPost.safeParse(await res.json());
    if (!parsed.success) return { ok: false, reason: 'error' };
    const { publishedAt, ...post } = parsed.data;
    return { ok: true, post: { ...post, date: formatDate(publishedAt) } };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
