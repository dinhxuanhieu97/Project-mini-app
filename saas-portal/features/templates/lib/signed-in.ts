/**
 * Hỏi trình duyệt đã đăng nhập chưa (S288). Cookie phiên chỉ gửi cho /api nên phải hỏi từ trình duyệt,
 * không dùng api(): khách chưa đăng nhập vẫn phải ở lại Kho mẫu.
 * Hai việc cần giữ:
 * - Đọc hết thân phản hồi. Bỏ ngỏ thì trình duyệt coi yêu cầu chưa xong và công cụ kiểm thử không bao giờ thấy trang rảnh.
 * - Nhiều nơi hỏi cùng lúc chỉ gọi mạng một lần. Xong rồi thì lần sau hỏi lại, không giữ kết quả cũ.
 */
let inflight: Promise<boolean> | null = null;

export function fetchSignedIn(fetchFn: typeof fetch = fetch): Promise<boolean> {
  inflight ??= (async () => {
    try {
      const res = await fetchFn('/api/proxy/auth/me');
      await res.text().catch(() => '');
      return res.ok;
    } catch {
      return false;
    }
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}
