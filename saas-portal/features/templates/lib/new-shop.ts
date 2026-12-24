import type { NewShopInput } from '@saas/schema';
import { api } from '../../../lib/client';
import { FLASH_KEY, SHOP_KEY } from '../../../lib/session-keys';

/** Mở trang Giao diện của cửa hàng vừa tạo. Tải lại cả trang để khung quản trị đọc danh sách cửa hàng mới. */
export function enterNewShop(id: string, message: string): void {
  localStorage.setItem(SHOP_KEY, id);
  sessionStorage.setItem(FLASH_KEY, message);
  window.location.assign('/builder');
}

/** Tài khoản đã đăng nhập tạo thêm cửa hàng từ mẫu. */
export async function openNewShop(input: NewShopInput, message: string): Promise<void> {
  const { id } = await api<{ id: string }>('/api/proxy/manage/shops', { method: 'POST', json: input });
  enterNewShop(id, message);
}
