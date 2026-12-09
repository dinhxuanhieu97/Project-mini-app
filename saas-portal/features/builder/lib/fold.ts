/** Chữ thường, bỏ dấu, gom khoảng trắng: để tìm "gia ban" ra "Giá bán". */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
}
