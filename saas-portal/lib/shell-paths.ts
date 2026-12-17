/**
 * Trang vẫn hiện trong khung quản trị khi tài khoản chưa thuộc cửa hàng nào (vừa xóa, hoặc chưa được mời):
 * Cài đặt để khôi phục cửa hàng, Kho mẫu để tạo cửa hàng mới. Trang khác chỉ hiện câu báo.
 */
export function opensWithoutShop(path: string) {
  return path === '/account' || path === '/mau' || path.startsWith('/mau/');
}
