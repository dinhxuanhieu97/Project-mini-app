import type { Link } from '@saas/schema';

/** Nút thao tác nhanh mong đợi của mẫu nhóm C, catalog.spec.ts dùng để đối chiếu. Mẫu không có nút thì khai mảng rỗng. */
export const expectedBanLeC: Record<string, [label: string, link: Link][]> = {
  'gio-nha': [],
  'cho-nha-minh': [
    ['Đi chợ', { kind: 'page', page: 'products' }],
    ['Ưu đãi', { kind: 'page', page: 'promotions' }],
    ['Giỏ hàng', { kind: 'page', page: 'cart' }],
    ['Đơn hàng', { kind: 'page', page: 'orders' }],
    ['Mẹo đi chợ', { kind: 'page', page: 'news' }],
    ['Hỏi cửa hàng', { kind: 'chat_oa' }],
    ['Góp ý', { kind: 'page', page: 'feedback' }],
    ['Tài khoản', { kind: 'page', page: 'account' }],
  ],
  'showroom-duong-moi': [
    ['Dòng xe', { kind: 'page', page: 'services' }],
    ['Ưu đãi', { kind: 'page', page: 'promotions' }],
    ['Lịch lái thử', { kind: 'page', page: 'orders' }],
    ['Hỏi giá xe', { kind: 'chat_oa' }],
    ['Cẩm nang', { kind: 'page', page: 'news' }],
    ['Tra hồ sơ', { kind: 'page', page: 'lookup' }],
    ['Góp ý', { kind: 'page', page: 'feedback' }],
    ['Tài khoản', { kind: 'page', page: 'account' }],
  ],
};
