/** Phần thuần của Kho mẫu (kiểm thử được). */
import type { BlockData } from '@saas/blocks';
import type { BlockType, TemplateView } from '@saas/schema';

export function previewData({ content }: TemplateView): BlockData {
  const { news, ...rest } = content;
  return { ...rest, news: news.map(({ publishedAt, ...n }) => ({ ...n, date: publishedAt.split('-').reverse().join('/') })) };
}

/** Ảnh nền phía sau điện thoại: ảnh món đầu tiên, vì banner của nhiều mẫu có chữ, làm mờ vẫn lộ ra hai bên máy (S353). */
export const templateScene = ({ content }: TemplateView): string | undefined =>
  (content.services[0] ?? content.products[0])?.imageUrl ?? content.banners[0]?.imageUrl;

/** Bỏ dấu để gõ "sieu thi" vẫn ra "Siêu thị". */
const plain = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();

export const industries = (list: TemplateView[]) => [...new Set(list.map((t) => t.industry))];

export function filterTemplates(list: TemplateView[], query: string, industry: string | null) {
  const q = plain(query);
  return list.filter((t) => (!industry || t.industry === industry) && (!q || plain(`${t.name} ${t.industry}`).includes(q)));
}

const BLOCK_NAMES: Partial<Record<BlockType, string>> = {
  quick_actions: 'Nút thao tác nhanh',
  category_grid: 'Danh mục',
  product_grid: 'Sản phẩm',
  service_grid: 'Dịch vụ',
  promotion: 'Ưu đãi',
  news: 'Tin tức',
};

export function templateFacts({ config, content }: TemplateView) {
  const main = content.services.length ? `${content.services.length} dịch vụ` : `${content.products.length} sản phẩm`;
  const parts = [
    main,
    ...(content.categories.length ? [`${content.categories.length} danh mục`] : []),
    `${content.banners.length} banner`,
    `${content.promotions.length} ưu đãi`,
  ];
  return {
    // Mẫu có thể có hai hàng sản phẩm; mỗi loại khối chỉ kể một lần.
    blocks: [...new Set(config.pages.home.blocks.flatMap((b) => BLOCK_NAMES[b.type as BlockType] ?? []))],
    navigation: config.navigation.items.map((i) => i.label).join(' · '),
    sample: `${parts.join(', ')}. Bạn sửa hoặc xóa được.`,
  };
}

/** Sau khi đăng nhập chỉ quay lại trang tạo cửa hàng của một mẫu; mọi địa chỉ khác về Tổng quan. */
/** Chỉ đi tiếp tới trang tạo shop từ mẫu của chính Portal. Giữ cả `/mau/...` cũ vì link đã gửi hoặc đã lưu vẫn còn dùng; Next tự chuyển sang `/kho-mau/...` (xem `next.config.mjs`). */
export const afterLogin = (next: string | null) => (next && /^\/(?:kho-mau|mau)\/[a-z0-9-]{1,40}\/tao$/.test(next) ? next : '/');

/** Link mở mẫu bằng chính Mini App (`?mau=`, S336), để quét QR xem trên điện thoại. */
export function templateDemoLink(runtimeUrl: string, slug: string): string {
  return `${runtimeUrl.replace(/\/$/, '')}/?mau=${encodeURIComponent(slug)}`;
}

/** Mẫu gợi ý dưới trang chi tiết: cùng ngành trước, thiếu thì thêm mẫu ngành khác. */
export function relatedTemplates(all: TemplateView[], t: TemplateView, count = 3): TemplateView[] {
  const others = all.filter((x) => x.slug !== t.slug);
  return [...others.filter((x) => x.industry === t.industry), ...others.filter((x) => x.industry !== t.industry)].slice(0, count);
}
