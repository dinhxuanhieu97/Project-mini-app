import type { BlockData } from '@saas/blocks';
import { PublicContent, TemplateDetails, TemplateSlug, validateAppConfig } from '@saas/schema';
import { formatDate } from './content';
import { RUNTIME_VERSION, type LaunchResult } from './launch';
import type { PostResult } from './post';
import type { ProductResult } from './product';

/**
 * Xem một mẫu trong Kho mẫu bằng chính Mini App (`?mau=<slug>`, S336): không có cửa hàng nào,
 * mọi dữ liệu lấy từ mẫu. Đặt hàng và đặt lịch bị chặn ở App.
 */

/** null là không xem mẫu; chuỗi rỗng là có tham số nhưng mã mẫu sai. */
export function templateFrom(search: string): string | null {
  const values = new URLSearchParams(search).getAll('mau');
  if (!values.length) return null;
  const slug = values[0]!.trim();
  return values.length === 1 && TemplateSlug.safeParse(slug).success ? slug : '';
}

/** Dải trên đầu và lời báo khi bấm đặt hàng, đặt lịch. */
export const DEMO_BANNER = 'Mẫu xem thử: hàng, giá và tin chỉ để minh họa';
export const DEMO_BLOCKED = 'Đây là mẫu xem thử nên chưa đặt được. Dùng mẫu này để mở cửa hàng của bạn.';

export interface TemplateDemo {
  data: BlockData;
  details: TemplateDetails;
}

export type TemplateLaunch = { result: LaunchResult; demo?: TemplateDemo };

export async function loadTemplate(apiUrl: string, slug: string, fetchFn: typeof fetch = fetch): Promise<TemplateLaunch> {
  if (!slug) return { result: { ok: false, reason: 'template_missing' } };
  let res: Response;
  try {
    res = await fetchFn(`${apiUrl.replace(/\/$/, '')}/v1/public/templates/${encodeURIComponent(slug)}`, { headers: { accept: 'application/json' } });
  } catch (e) {
    return { result: { ok: false, reason: 'network', detail: e instanceof Error ? e.message : String(e) } };
  }
  if (res.status === 404) return { result: { ok: false, reason: 'template_missing' } };
  if (!res.ok) return { result: { ok: false, reason: 'server', detail: `HTTP ${res.status}` } };

  let body: { slug?: unknown; name?: unknown; config?: unknown; content?: unknown; details?: unknown };
  try {
    body = await res.json();
  } catch {
    return { result: { ok: false, reason: 'server', detail: 'Phản hồi không phải JSON' } };
  }
  if (typeof body.name !== 'string' || !body.name) return { result: { ok: false, reason: 'server', detail: 'Thiếu tên mẫu' } };
  const v = validateAppConfig(body.config, { runtimeVersion: RUNTIME_VERSION });
  if (!v.ok) return { result: { ok: false, reason: 'incompatible', detail: v.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') } };
  const content = PublicContent.safeParse(body.content);
  if (!content.success) return { result: { ok: false, reason: 'server', detail: 'Nội dung mẫu sai' } };
  const details = TemplateDetails.safeParse(body.details ?? {});

  const { news, ...rest } = content.data;
  const id = `mau-${slug}`;
  return {
    result: { ok: true, launch: { merchant: { id, name: body.name }, app: { id, releaseVersion: 0 }, config: v.config, demo: true } },
    demo: {
      data: { ...rest, news: news.map(({ publishedAt, ...n }) => ({ ...n, date: formatDate(publishedAt) })) },
      details: details.success ? details.data : { products: {}, posts: {} },
    },
  };
}

/** Trang chi tiết sản phẩm của mẫu: dựng từ danh sách, ảnh chính là ảnh duy nhất. */
export function demoProduct({ data, details }: TemplateDemo, id: string): ProductResult {
  const p = data.products?.find((x) => x.id === id);
  if (!p) return { ok: false, reason: 'gone' };
  const description = details.products[id];
  return {
    ok: true,
    product: {
      id: p.id,
      name: p.name,
      price: p.price,
      ...(p.originalPrice !== undefined ? { originalPrice: p.originalPrice } : {}),
      ...(p.unit ? { unit: p.unit } : {}),
      ...(p.categoryId ? { categoryId: p.categoryId } : {}),
      ...(description ? { description } : {}),
      variants: p.variants ?? [],
      images: p.imageUrl ? [p.imageUrl] : [],
      ...(p.imageUrl ? { imageUrl: p.imageUrl } : {}),
    },
  };
}

export function demoPost({ data, details }: TemplateDemo, id: string): PostResult {
  const n = data.news?.find((x) => x.id === id);
  if (!n) return { ok: false, reason: 'gone' };
  const body = details.posts[id];
  return {
    ok: true,
    post: {
      id: n.id,
      title: n.title,
      date: n.date,
      ...(n.tag ? { tag: n.tag } : {}),
      ...(n.imageUrl ? { imageUrl: n.imageUrl } : {}),
      ...(body ? { body } : {}),
    },
  };
}
