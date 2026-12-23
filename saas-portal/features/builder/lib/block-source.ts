/** Khối lấy nội dung từ mục nào của Portal: chủ shop sửa ảnh, tên, giá ở đó chứ không trong khối. */
import type { BlockData } from '@saas/blocks';
import type { BlockType } from '@saas/schema';
import type { T } from '../../../lib/i18n/messages';

interface Source {
  /** Loại nội dung, cũng là khóa chữ trong `builder.source`. */
  kind: 'banner' | 'category' | 'product' | 'service' | 'promotion' | 'post';
  list: 'banners' | 'categories' | 'products' | 'services' | 'promotions' | 'news';
}

const SOURCES: Partial<Record<BlockType, Source>> = {
  banner: { kind: 'banner', list: 'banners' },
  category_grid: { kind: 'category', list: 'categories' },
  product_grid: { kind: 'product', list: 'products' },
  service_grid: { kind: 'service', list: 'services' },
  promotion: { kind: 'promotion', list: 'promotions' },
  news: { kind: 'post', list: 'news' },
};

export function blockSource(type: BlockType, data: BlockData | undefined, t: T<'builder'>) {
  const s = SOURCES[type];
  if (!s) return null;
  const items: { imageUrl?: string }[] | undefined = data && (data[s.list] ?? []);
  return {
    href: `/content/${s.kind}`,
    hint: t('source.hint', { menu: t(`source.${s.kind}.menu`) }),
    // Chưa tải xong thì không đoán số lượng.
    status: !items ? '' : items.length ? t(`source.${s.kind}.shown`, { n: items.length }) : t(`source.${s.kind}.none`),
    action: t(`source.${s.kind}.${items && !items.length ? 'add' : 'manage'}`),
    images: (items ?? []).flatMap((i) => i.imageUrl ?? []).slice(0, 6),
  };
}
