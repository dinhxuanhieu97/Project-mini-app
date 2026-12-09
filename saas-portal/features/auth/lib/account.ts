/** Đọc mã trong liên kết thư (?token=) rồi xóa khỏi thanh địa chỉ, để mã không nằm lại trong lịch sử trình duyệt. */
export function takeToken(): string | null {
  const url = new URL(window.location.href);
  const token = url.searchParams.get('token');
  if (token) {
    url.searchParams.delete('token');
    window.history.replaceState(null, '', url.pathname + url.search);
  }
  return token;
}
