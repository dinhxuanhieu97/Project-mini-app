/**
 * S133: các trang theo mẫu builder.miniapp.vn mà Portal chưa làm. Vẫn có mặt trong menu để người dùng
 * thấy lộ trình; mở ra là banner "Đang phát triển". Làm xong trang nào thì chuyển nó thành `app/(admin)/<route>/`
 * và xóa khỏi danh mục này. Tên trang ở nhóm chữ `shell`, mô tả ở nhóm `soon`.
 */
import type { Messages } from '../../../lib/i18n/messages';

export type ComingSoonSlug = keyof Messages['soon']['page'];
export interface ComingSoonPage {
  slug: ComingSoonSlug;
}
/** Mỗi trang nêu ba việc dự kiến làm được. */
export const PLANS = ['1', '2', '3'] as const;

export const COMING_SOON: ComingSoonPage[] = [
  { slug: 'loyalty' },
  { slug: 'affiliate' },
  { slug: 'warranty' },
  { slug: 'survey' },
  { slug: 'queue' },
  { slug: 'minichat' },
  { slug: 'minigame' },
  { slug: 'domain' },
];

export function findComingSoon(slug: string): ComingSoonPage | undefined {
  return COMING_SOON.find((p) => p.slug === slug);
}
