/** Tình trạng lưu, đặt cạnh nút Lưu để thấy ngay ở chỗ vừa bấm. */
export function SaveStatus({ saved, dirty, failed }: { saved: boolean; dirty: boolean; failed: boolean }) {
  const [tone, text] = failed
    ? ['error', 'Chưa lưu được. Xem lỗi ở đầu trang.']
    : saved
      ? ['ok', '✓ Đã lưu']
      : dirty
        ? ['dirty', 'Có thay đổi chưa lưu']
        : ['ok', ''];
  // Luôn có mặt trong trang để trình đọc màn hình đọc được khi chữ đổi.
  return (
    <span role="status" className={`save-status save-status--${tone}`}>
      {text}
    </span>
  );
}
