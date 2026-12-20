/** Khối lấy nội dung từ mục nào của Portal: chủ shop sửa ảnh, tên, giá ở đó chứ không trong khối. */
import type { BlockData } from '@saas/blocks';
import type { BlockType, ContentKind } from '@saas/schema';

interface Source {
  kind: ContentKind;
  list: 'banners' | 'categories' | 'products' | 'services' | 'promotions' | 'news';
  noun: string;
  /** Tên mục trên menu. */
  menu: string;
}

const SOURCES: Partial<Record<BlockType, Source>> = {
  banner: { kind: 'banner', list: 'banners', noun: 'banner', menu: 'Banner' },
  category_grid: { kind: 'category', list: 'categories', noun: 'danh mục', menu: 'Danh mục' },
  product_grid: { kind: 'product', list: 'products', noun: 'sản phẩm', menu: 'Sản phẩm' },
  service_grid: { kind: 'service', list: 'services', noun: 'dịch vụ', menu: 'Dịch vụ' },
  promotion: { kind: 'promotion', list: 'promotions', noun: 'ưu đãi', menu: 'Ưu đãi' },
  news: { kind: 'post', list: 'news', noun: 'tin tức', menu: 'Tin tức' },
};

export function blockSource(type: BlockType, data: BlockData | undefined) {
  const s = SOURCES[type];
  if (!s) return null;
  const items: { imageUrl?: string }[] | undefined = data && (data[s.list] ?? []);
  return {
    href: `/content/${s.kind}`,
    hint: `Ảnh và nội dung của khối này thêm ở mục “${s.menu}”. Nếu đã xuất bản, nội dung đổi ngay trên bản web.`,
    // Chưa tải xong thì không đoán số lượng.
    status: !items ? '' : items.length ? `Đang hiện: ${items.length} ${s.noun}.` : `Chưa có ${s.noun} nào đang hiện.`,
    action: items && !items.length ? `Thêm ${s.noun}` : `Quản lý ${s.noun}`,
    images: (items ?? []).flatMap((i) => i.imageUrl ?? []).slice(0, 6),
  };
}
