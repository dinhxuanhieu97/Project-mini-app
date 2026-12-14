import { publicReadUrl } from './launch';
import { PublicPost } from '@saas/schema';
import { formatDate } from './content';

export type PostResult = { ok: true; post: Omit<PublicPost, 'publishedAt'> & { date: string } } | { ok: false; reason: 'gone' | 'error' | 'preview_expired' };

export async function loadPost(apiUrl: string, merchantId: string, id: string, fetchFn: typeof fetch = fetch, preview: string | null = null): Promise<PostResult> {
  try {
    const url = publicReadUrl(apiUrl, `posts/${encodeURIComponent(id)}`, merchantId, preview);
    const res = await fetchFn(url, { headers: { accept: 'application/json' } });
    if (res.status === 401 && preview !== null) return { ok: false, reason: 'preview_expired' };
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
