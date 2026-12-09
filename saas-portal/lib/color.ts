/** Mã màu người dùng tự nhập: nhận có hoặc không có dấu #, dạng 3, 6 hoặc 8 ký tự. */
export function parseColor(text: string): string | null {
  const hex = text.trim().replace(/^#/, '').toLowerCase();
  if (!/^([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(hex)) return null;
  return `#${hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex}`;
}

/** Ô đang gõ có khác màu đang dùng không (chỉ khác hoa thường hay thiếu dấu # thì không tính). */
export const colorPending = (text: string, value: string) => text !== value && (!parseColor(text) || parseColor(text) !== value.toLowerCase());
