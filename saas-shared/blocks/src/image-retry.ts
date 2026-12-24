/** Các lần chờ trước khi tải lại ảnh lỗi. Tổng dài hơn 60 giây, vì giới hạn lượt tải của máy chủ tính theo phút. */
export const IMAGE_RETRY_DELAYS = [2_000, 15_000, 60_000];

/**
 * Ảnh tải lỗi (mạng chập chờn, máy chủ tạm từ chối) thì tự tải lại thay vì để khung vỡ tới khi khách tải lại trang (S460).
 * Trong lúc chờ, ảnh mang `data-retrying` để CSS giấu biểu tượng ảnh vỡ. Trả về hàm dừng.
 */
export function retryImages(root: Document | HTMLElement, delays: readonly number[] = IMAGE_RETRY_DELAYS): () => void {
  const tries = new WeakMap<HTMLImageElement, { src: string; count: number }>();
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const failed = (img: HTMLImageElement) => {
    const { src } = img;
    if (!/^https?:/.test(src)) return;
    const before = tries.get(img);
    const count = before?.src === src ? before.count : 0;
    const delay = delays[count];
    if (delay === undefined) return img.removeAttribute('data-retrying');
    tries.set(img, { src, count: count + 1 });
    img.setAttribute('data-retrying', '');
    // Lệch nhau một chút để hàng chục ảnh không cùng gọi một lúc.
    const timer = setTimeout(() => {
      timers.delete(timer);
      // Ảnh đã bị gỡ hoặc đổi sang ảnh khác trong lúc chờ thì thôi.
      if (!img.isConnected || img.src !== src) return;
      // WebKit (Safari, Zalo trên iPhone) bỏ qua lệnh gán lại đúng địa chỉ vừa lỗi: phải gỡ `src` trước (S460).
      img.removeAttribute('src');
      img.src = src;
    }, delay * (1 + Math.random() * 0.25));
    timers.add(timer);
  };
  const isImage = (t: EventTarget | null): t is HTMLImageElement => (t as Element | null)?.tagName === 'IMG';
  const onError = (e: Event) => isImage(e.target) && failed(e.target);
  const onLoad = (e: Event) => isImage(e.target) && e.target.removeAttribute('data-retrying');

  // `error` và `load` của ảnh không nổi bọt nên phải nghe ở pha bắt.
  root.addEventListener('error', onError, true);
  root.addEventListener('load', onLoad, true);
  // Ảnh có sẵn từ máy chủ có thể đã lỗi trước khi mã này chạy.
  root.querySelectorAll('img').forEach((img) => img.complete && !img.naturalWidth && failed(img));

  return () => {
    root.removeEventListener('error', onError, true);
    root.removeEventListener('load', onLoad, true);
    for (const timer of timers) clearTimeout(timer);
  };
}
