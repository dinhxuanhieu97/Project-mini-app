import { publicReadUrl } from './launch';
import { PublicProduct } from '@saas/schema';

export type ProductResult = { ok: true; product: PublicProduct } | { ok: false; reason: 'gone' | 'error' | 'preview_expired' };

export async function loadProduct(apiUrl: string, merchantId: string, id: string, fetchFn: typeof fetch = fetch, preview: string | null = null): Promise<ProductResult> {
  try {
    const url = publicReadUrl(apiUrl, `products/${encodeURIComponent(id)}`, merchantId, preview);
    const res = await fetchFn(url, { headers: { accept: 'application/json' } });
    if (res.status === 401 && preview !== null) return { ok: false, reason: 'preview_expired' };
    if (res.status === 404) return { ok: false, reason: 'gone' };
    if (!res.ok) return { ok: false, reason: 'error' };
    const parsed = PublicProduct.safeParse(await res.json());
    return parsed.success ? { ok: true, product: parsed.data } : { ok: false, reason: 'error' };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
