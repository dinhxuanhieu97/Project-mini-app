import type { Link } from '@saas/schema';

/** Nút thao tác nhanh mong đợi của mẫu nhóm A, catalog.spec.ts dùng để đối chiếu. Mẫu không có nút thì khai mảng rỗng. */
export const expectedBanLeA: Record<string, [label: string, link: Link][]> = {
  'tu-do': [],
  'nha-boss': [['Đơn đã đặt', { kind: 'page', page: 'orders' }], ['Ưu đãi', { kind: 'page', page: 'promotions' }], ['Hỏi cửa hàng', { kind: 'chat_oa' }]],
  'pho-dien': [],
  'be-bong': [],
};
