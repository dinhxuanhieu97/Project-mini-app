/** Mốc cuộn của các bước 01, 02, 03 trong khối hành trình (S332). Đơn vị: px cuộn. */
export function stepThresholds(first: number, step: number, count: number) {
  return Array.from({ length: count }, (_, index) => first + index * step);
}

/** Bước đang bật ở vị trí cuộn `y`; chưa tới mốc đầu thì `null`. */
export function stepAt(y: number, thresholds: readonly number[]) {
  const index = thresholds.filter((threshold) => y >= threshold).length - 1;
  return index < 0 ? null : index;
}

/** Quãng cuộn thêm dưới cột bước: đủ đổi hết các bước, bước cuối giữ thêm 0,6 bước. */
export function runwayHeight(step: number, count: number) {
  return step * (count - 1) + Math.round(step * 0.6);
}
