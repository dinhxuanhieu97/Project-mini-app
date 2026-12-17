/**
 * Trang vẫn hiện trong khung quản trị khi tài khoản chưa thuộc cửa hàng nào (vừa xóa, hoặc chưa được mời):
 * Cài đặt để khôi phục cửa hàng, Kho mẫu để tạo cửa hàng mới. Trang khác chỉ hiện câu báo.
 */
export function opensWithoutShop(path: string) {
  return path === '/account' || isGalleryPath(path);
}

/** Kho mẫu (`/kho-mau`, `/kho-mau/:slug`, `/kho-mau/:slug/tao`): lưới nhiều cột, cần trọn bề ngang, không bó vào cột 760px của form. */
export function isGalleryPath(path: string) {
  return path === '/kho-mau' || path.startsWith('/kho-mau/');
}
