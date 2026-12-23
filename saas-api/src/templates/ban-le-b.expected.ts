import type { Link } from '@saas/schema';

/** Nút thao tác nhanh mong đợi của mẫu nhóm B, catalog.spec.ts dùng để đối chiếu. Mẫu không có nút thì khai mảng rỗng. */
export const expectedBanLeB: Record<string, [label: string, link: Link][]> = {
  'nha-to-am': [],
  'tram-cong-nghe': [],
  'bep-vui': [],
  'dien-may-sang': [],
};
