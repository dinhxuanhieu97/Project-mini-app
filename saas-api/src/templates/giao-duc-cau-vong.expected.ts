import type { Link } from '@saas/schema';

/** Lối tắt mong đợi của Trường Cầu Vồng, catalog.spec.ts dùng để đối chiếu. */
export const expectedCauVong: Record<string, [label: string, link: Link][]> = {
  'truong-cau-vong': [
    ['Đặt lịch tham quan', { kind: 'page', page: 'services' }],
    ['Tin nhà trường', { kind: 'page', page: 'news' }],
    ['Tra hồ sơ', { kind: 'page', page: 'lookup' }],
    ['Nhắn trường', { kind: 'chat_oa' }],
  ],
};
