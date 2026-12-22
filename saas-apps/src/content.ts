import { publicReadUrl } from './launch';
import { withStock, type BlockData } from '@saas/blocks';
import { PublicContent } from '@saas/schema';

export const formatDate = (iso: string) => iso.split('-').reverse().join('/');

/**
 * Nội dung CMS của shop. Lỗi ở đây không chặn Mini App: trả undefined để các khối vẽ khung chờ.
 * Dữ liệu được kiểm lại bằng schema (liên kết ra ngoài hay URL ảnh lạ giao thức bị loại cả gói).
 */
export function loadContent(apiUrl: string, merchantId: string, fetchFn?: typeof fetch): Promise<BlockData | undefined>;
export function loadContent(apiUrl: string, merchantId: string, fetchFn: typeof fetch, preview: string | null): Promise<BlockData | undefined | 'preview_expired'>;
export async function loadContent(apiUrl: string, merchantId: string, fetchFn: typeof fetch = fetch, preview: string | null = null): Promise<BlockData | undefined | 'preview_expired'> {
  try {
    const res = await fetchFn(publicReadUrl(apiUrl, 'content', merchantId, preview), {
      headers: { accept: 'application/json' },
    });
    if (res.status === 401 && preview !== null) return 'preview_expired';
    if (!res.ok) return undefined;
    const parsed = PublicContent.safeParse(await res.json());
    if (!parsed.success) return undefined;
    const { news, products, ...rest } = parsed.data;
    return { ...rest, products: products.map(withStock), news: news.map(({ publishedAt, ...n }) => ({ ...n, date: formatDate(publishedAt) })) };
  } catch {
    return undefined;
  }
}
