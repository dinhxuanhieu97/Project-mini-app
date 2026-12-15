/** Bỏ dấu, chữ thường: gõ "don hang" vẫn ra "đơn hàng". */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();

/** Mọi từ đã gõ đều phải có trong nội dung. */
export const matches = (query: string, ...texts: string[]) => {
  const hay = fold(texts.join(' '));
  return fold(query)
    .split(/\s+/)
    .every((w) => hay.includes(w));
};
