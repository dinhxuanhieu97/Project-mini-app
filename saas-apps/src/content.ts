import { publicReadUrl } from './launch';
import { contactView, withStock, type BlockData } from '@saas/blocks';
import { PublicContent } from '@saas/schema';

export const formatDate = (iso: string) => iso.split('-').reverse().join('/');

/** Quá lâu thì coi là lỗi, để khách có nút Thử lại thay vì chờ mãi (S445). */
const CONTENT_TIMEOUT_MS = 20_000;

/**
 * Nội dung CMS của shop. Lỗi ở đây không chặn Mini App: trả undefined để Trang chủ báo và mời thử lại.
 * Dữ liệu được kiểm lại bằng schema (liên kết ra ngoài hay URL ảnh lạ giao thức bị loại cả gói).
 */
export function loadContent(apiUrl: string, merchantId: string, fetchFn?: typeof fetch): Promise<BlockData | undefined>;
export function loadContent(apiUrl: string, merchantId: string, fetchFn: typeof fetch, preview: string | null): Promise<BlockData | undefined | 'preview_expired'>;
export async function loadContent(apiUrl: string, merchantId: string, fetchFn: typeof fetch = fetch, preview: string | null = null): Promise<BlockData | undefined | 'preview_expired'> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), CONTENT_TIMEOUT_MS);
  try {
    const res = await fetchFn(publicReadUrl(apiUrl, 'content', merchantId, preview), {
      headers: { accept: 'application/json' },
      signal: stop.signal,
    });
    if (res.status === 401 && preview !== null) return 'preview_expired';
    if (!res.ok) return undefined;
    const parsed = PublicContent.safeParse(await res.json());
    if (!parsed.success) return undefined;
    const { news, products, ...rest } = parsed.data;
    return contactView({ ...rest, products: products.map(withStock), news: news.map(({ publishedAt, ...n }) => ({ ...n, date: formatDate(publishedAt) })) });
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
