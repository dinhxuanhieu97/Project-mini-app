/** Lý do chưa lưu hoặc chưa xuất bản được, là khóa trong `builder.gate`. */
export type Gate = 'colorPending' | 'verifyEmail';

/** Lưu nháp bị chặn khi còn màu chưa áp dụng: màu đó không nằm trong bản nháp nên sẽ bị bỏ sót. */
export function draftBlock(pendingColors: number): Gate | null {
  return pendingColors > 0 ? 'colorPending' : null;
}

/** Xuất bản cần email đã xác minh (máy chủ cũng kiểm) và không còn màu chờ OK. */
export function publishBlock(s: { pendingColors: number; emailVerified: boolean }): Gate | null {
  if (!s.emailVerified) return 'verifyEmail';
  return draftBlock(s.pendingColors);
}
