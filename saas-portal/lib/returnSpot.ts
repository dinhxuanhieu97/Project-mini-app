/**
 * Mở một dòng rồi quay lại thì danh sách hiện ngay ở đúng chỗ đang xem.
 * Chỉ giữ trong bộ nhớ của tab, một danh sách gần nhất: tải lại trang hoặc đăng xuất là mất.
 */
export interface Anchor {
  /** Dòng đã bấm (`data-row`) và khoảng cách từ dòng đó tới mép trên màn hình. */
  id?: string;
  top: number;
  y: number;
}

export function anchorOf(target: Element): Anchor {
  const row = target.closest<HTMLElement>('[data-row]');
  return { id: row?.dataset.row, top: row?.getBoundingClientRect().top ?? 0, y: window.scrollY };
}

/** Về chỗ cũ, rồi chỉnh theo dòng đã bấm: phần phía trên cao thấp khác đi vẫn đúng dòng đó. */
export function restoreAnchor({ id, top, y }: Anchor) {
  window.scrollTo({ top: y, behavior: 'instant' });
  const row = id ? document.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`) : null;
  if (row) window.scrollBy({ top: row.getBoundingClientRect().top - top, behavior: 'instant' });
  row?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true });
}

let spot: { id: string; key: string; anchor: Anchor; data: unknown } | undefined;
let returning = false;

/** `key` gồm người dùng và cửa hàng, để không lẫn dữ liệu. */
export function saveSpot(key: string, anchor: Anchor, data: unknown) {
  const id = `${Date.now()}`;
  spot = { id, key, anchor, data };
  returning = false;
  // Đánh dấu mục lịch sử của danh sách: quay lại bằng nút trình duyệt hay vuốt thì nhận ra đúng mục này.
  if (typeof window !== 'undefined') window.history.replaceState({ ...window.history.state, spot: id }, '');
}

export const hasSpot = (key: string) => spot?.key === key;

/** Gọi khi bấm nút Quay lại trên trang. Mở từ menu thì không gọi: danh sách bắt đầu từ đầu. */
export function markReturn() {
  returning = !!spot;
}

export function peekSpot<T>(key: string): { anchor: Anchor; data: T } | undefined {
  const back = returning || (typeof window !== 'undefined' && !!spot && window.history.state?.spot === spot.id);
  return back && spot?.key === key ? { anchor: spot.anchor, data: spot.data as T } : undefined;
}

export function settleSpot() {
  spot = undefined;
  returning = false;
}
