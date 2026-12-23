/**
 * Chữ được ghi vào cấu hình của shop khi thêm khối hoặc mục mới. Khách mua hàng đọc chữ này,
 * nên luôn là tiếng Việt, kể cả khi Portal đang ở ngôn ngữ khác (ADR-006). Không chuyển sang `messages/`.
 */
import type { BlockType } from '@saas/schema';
import type { Props } from './builder';

const latest = { kind: 'latest', limit: 8 };

/** Giá trị khi tạo mới, phần không suy ra được từ schema. */
export const CREATE: Record<BlockType, { create: (shop: string) => Props; createItem?: () => Props }> = {
  header: { create: (shop) => ({ title: shop }) },
  banner: { create: () => ({}) },
  quick_actions: {
    createItem: () => ({ label: 'Nút mới', icon: 'star', link: { kind: 'page', page: 'services' } }),
    create: () => ({ items: [{ label: 'Đặt lịch', icon: 'calendar', link: { kind: 'page', page: 'services' } }] }),
  },
  category_grid: { create: () => ({ title: 'Danh mục' }) },
  product_grid: { create: () => ({ title: 'Sản phẩm', source: { ...latest } }) },
  service_grid: { create: () => ({ title: 'Dịch vụ', source: { ...latest } }) },
  promotion: { create: () => ({ title: 'Ưu đãi' }) },
  cta_oa: { create: (shop) => ({ title: shop, buttonLabel: 'Quan tâm' }) },
  news: { create: () => ({ title: 'Tin tức' }) },
  benefits: {
    createItem: () => ({ title: 'Cam kết mới', icon: 'shield' }),
    create: () => ({ items: [{ title: 'Chính hãng', icon: 'shield' }] }),
  },
  partners: {
    createItem: () => ({ name: 'Đối tác mới' }),
    create: () => ({ title: 'Đối tác', items: [{ name: 'Đối tác 1' }] }),
  },
  membership: { create: () => ({}) },
  cta: { create: () => ({ title: 'Đặt lịch hôm nay', subtitle: 'Chọn giờ phù hợp với bạn', buttonLabel: 'Đặt lịch', link: { kind: 'page', page: 'services' } }) },
};

/** Nút mẫu trong hình của khối Thao tác nhanh ở hộp "Thêm khối"; chỉ để nhìn. */
export const SAMPLE_ACTIONS = (['Đặt lịch', 'Sản phẩm', 'Ưu đãi', 'Tin tức', 'Cá nhân'] as const).map((label, index) => ({
  label,
  icon: (['calendar', 'bag', 'gift', 'news', 'user'] as const)[index],
  link: { kind: 'page', page: 'home' },
}));
