import type { SystemPage } from '@saas/schema';

/** Tên trang như khách thấy trong Mini App, nên luôn là tiếng Việt. Tên trang cho người dùng Portal nằm ở `messages/<ngôn ngữ>/content.json`. */
export const PAGE_NAMES: Record<SystemPage, string> = {
  home: 'Trang chủ',
  products: 'Sản phẩm',
  services: 'Dịch vụ',
  news: 'Tin tức',
  cart: 'Giỏ hàng',
  account: 'Cá nhân',
  promotions: 'Ưu đãi',
  branches: 'Chi nhánh',
  orders: 'Đơn hàng',
  about: 'Giới thiệu',
  feedback: 'Phản ánh',
  lookup: 'Tra cứu hồ sơ',
};
