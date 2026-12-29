/** Đi vòng qua hai đầu để mẫu liền trước luôn ở bên trái. */
export function deckOffset(index: number, current: number, count: number) {
  const distance = (index - current + count) % count;
  return distance > count / 2 ? distance - count : distance;
}

export function swipeStep(distance: number) {
  return Math.abs(distance) < 40 ? 0 : distance < 0 ? 1 : -1;
}
