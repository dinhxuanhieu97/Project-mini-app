/** Lịch sử Hoàn tác / Làm lại cho bản nháp giao diện. Hàm thuần, không đụng React hay đồng hồ. */

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  /** Thời điểm của lần sửa gần nhất (ms), để gộp các lần gõ liên tiếp. 0 = không gộp. */
  at: number;
}

export const MAX_HISTORY = 100;
/** Hai lần sửa cách nhau dưới ngần này được tính là một bước (gõ từng chữ không thành từng bước Hoàn tác). */
export const COALESCE_MS = 600;

export const startHistory = <T>(value: T): History<T> => ({ past: [], present: value, future: [], at: 0 });

export function commit<T>(h: History<T>, next: T, at: number, equal: (a: T, b: T) => boolean): History<T> {
  if (equal(h.present, next)) return h;
  if (h.past.length > 0 && h.future.length === 0 && at - h.at < COALESCE_MS) return { ...h, present: next, at };
  return { past: [...h.past, h.present].slice(-MAX_HISTORY), present: next, future: [], at };
}

export function undo<T>(h: History<T>): History<T> {
  if (h.past.length === 0) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1]!, future: [h.present, ...h.future], at: 0 };
}

export function redo<T>(h: History<T>): History<T> {
  if (h.future.length === 0) return h;
  return { past: [...h.past, h.present], present: h.future[0]!, future: h.future.slice(1), at: 0 };
}

/** Đổi giá trị hiện tại mà không thêm bước (máy chủ chuẩn hóa lại bản vừa lưu). */
export const replacePresent = <T>(h: History<T>, value: T): History<T> => ({ ...h, present: value });

export const canUndo = (h: History<unknown>) => h.past.length > 0;
export const canRedo = (h: History<unknown>) => h.future.length > 0;
