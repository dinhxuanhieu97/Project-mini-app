/** Khoảng chừa giữa mục và mép khung cuộn. */
const GAP = 8;

/** `scrollTop` mới để mục nằm trọn trong khung cuộn; mục đang thấy thì giữ nguyên (S417). */
export function scrollToShow(box: { top: number; bottom: number; scrollTop: number }, item: { top: number; bottom: number }) {
  if (item.top < box.top + GAP) return box.scrollTop - (box.top + GAP - item.top);
  if (item.bottom > box.bottom - GAP) return box.scrollTop + (item.bottom - box.bottom + GAP);
  return box.scrollTop;
}
