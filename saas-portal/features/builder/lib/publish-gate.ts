export const COLOR_PENDING_MESSAGE = 'Còn màu chưa bấm OK. Bấm OK để áp dụng màu rồi mới lưu hoặc xuất bản.';
export const VERIFY_EMAIL_MESSAGE = 'Xác minh email trước khi xuất bản. Chưa thấy thư thì bấm "Gửi lại thư xác minh".';

/** Lưu nháp bị chặn khi còn màu chưa áp dụng: màu đó không nằm trong bản nháp nên sẽ bị bỏ sót. */
export function draftBlock(pendingColors: number): string | null {
  return pendingColors > 0 ? COLOR_PENDING_MESSAGE : null;
}

/** Xuất bản cần email đã xác minh (máy chủ cũng kiểm) và không còn màu chờ OK. */
export function publishBlock(s: { pendingColors: number; emailVerified: boolean }): string | null {
  if (!s.emailVerified) return VERIFY_EMAIL_MESSAGE;
  return draftBlock(s.pendingColors);
}
