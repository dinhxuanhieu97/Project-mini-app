/** Chọn ảnh từ thư viện ảnh của shop (S101). Mã thuần, có test. */
import type { ManageProfile, ShopProfile } from '@saas/schema';

export interface PickedImage {
  id: string;
  url: string;
}

/** Thêm ảnh vào thư viện ảnh của mục nội dung: bỏ trùng, không vượt giới hạn. Không đổi thì trả lại đúng danh sách cũ. */
export function addToGallery<T extends PickedImage>(list: T[], item: T, max: number): T[] {
  if (list.length >= max || list.some((g) => g.id === item.id)) return list;
  return [...list, item];
}

/** Hồ sơ gửi lên khi đổi logo: giữ thông tin khác, bỏ `logoUrl` (máy chủ tự tính). */
export function profileWithLogo(p: ManageProfile, logoId: string | undefined): ShopProfile {
  const { logoUrl: _url, logoId: _id, ...rest } = p;
  return logoId ? { ...rest, logoId } : rest;
}
