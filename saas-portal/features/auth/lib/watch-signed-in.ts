import { SIGNED_IN_SIGNAL_KEY } from '../../../lib/session-keys';

/**
 * Trang đăng nhập tự nhận ra người đã đăng nhập (S471): hỏi khi vào trang, ngay khi tab khác báo đã vào Portal
 * (`announceSignedIn`), và mỗi lần quay lại tab, cửa sổ (phòng khi tín hiệu không tới). Cookie phiên chỉ gửi cho /api nên máy chủ Portal không tự biết được lúc vẽ trang.
 */
export interface WatchSignedIn {
  win: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  doc: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>;
  check: () => Promise<boolean>;
  /** Đã đăng nhập: rời trang. Gọi nhiều nhất một lần. */
  signedIn: () => void;
  /** Chưa đăng nhập, API lỗi hoặc hỏi quá lâu: hiện form. */
  signedOut: () => void;
  timeoutMs?: number;
}

export function watchSignedIn({ win, doc, check, signedIn, signedOut, timeoutMs = 3000 }: WatchSignedIn): () => void {
  let done = false;
  // Mạng treo thì vẫn phải đăng nhập được. Trả lời "đã đăng nhập" tới muộn vẫn được dùng.
  const timer = setTimeout(signedOut, timeoutMs);
  const ask = async () => {
    const ok = await check().catch(() => false);
    if (done) return;
    clearTimeout(timer);
    if (!ok) return signedOut();
    stop();
    signedIn();
  };
  const back = () => {
    if (doc.visibilityState === 'visible') void ask();
  };
  const heard = (e: Event) => {
    const { key, newValue } = e as StorageEvent;
    if (key === SIGNED_IN_SIGNAL_KEY && newValue) void ask();
  };
  function stop() {
    done = true;
    clearTimeout(timer);
    doc.removeEventListener('visibilitychange', back);
    win.removeEventListener('focus', back);
    win.removeEventListener('pageshow', back);
    win.removeEventListener('storage', heard);
  }
  doc.addEventListener('visibilitychange', back);
  win.addEventListener('focus', back);
  // Nút Quay lại có thể mở trang từ bộ nhớ đệm mà không chạy lại từ đầu.
  win.addEventListener('pageshow', back);
  win.addEventListener('storage', heard);
  void ask();
  return stop;
}
