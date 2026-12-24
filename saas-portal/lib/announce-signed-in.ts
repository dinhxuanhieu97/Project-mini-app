import { SIGNED_IN_SIGNAL_KEY } from './session-keys';

/** Báo cho các tab khác cùng trang. Sự kiện `storage` không bắn lại ở chính tab ghi. Bên nhận tự hỏi lại phiên, không tin tín hiệu suông. */
export function announceSignedIn(store?: Pick<Storage, 'setItem'>): void {
  try {
    (store ?? localStorage).setItem(SIGNED_IN_SIGNAL_KEY, String(Date.now()));
  } catch {
    // Trình duyệt chặn lưu trữ: tab kia vẫn kiểm lại khi được mở ra.
  }
}
