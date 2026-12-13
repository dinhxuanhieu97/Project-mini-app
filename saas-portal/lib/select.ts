/** Logic thuần của ô chọn tự dựng (components/ui/SelectMenu), theo mẫu combobox chỉ chọn của WAI-ARIA. */
export interface SelectState {
  open: boolean;
  active: number;
  selected: number;
  count: number;
}

/** Phím trên nút chọn. Trả null khi phím không thuộc ô chọn để trình duyệt xử lý tiếp. */
export function selectKey(key: string, { open, active, selected, count }: SelectState): { open: boolean; active: number; pick?: number } | null {
  if (!open) return ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(key) ? { open: true, active: selected } : null;
  if (key === 'Escape') return { open: false, active };
  if (key === 'Enter' || key === ' ') return { open: false, active, pick: active };
  const next = { ArrowDown: active + 1, ArrowUp: active - 1, PageDown: active + 10, PageUp: active - 10, Home: 0, End: count - 1 }[key];
  return next === undefined ? null : { open: true, active: Math.min(Math.max(next, 0), count - 1) };
}

/** Gõ để nhảy như `<select>` gốc: tìm mục bắt đầu bằng chuỗi vừa gõ; một ký tự thì tìm tiếp từ sau mục đang trỏ. */
export function matchTyped(labels: string[], typed: string, active: number): number {
  const query = typed.toLocaleLowerCase('vi');
  const from = query.length === 1 ? active + 1 : active;
  for (let step = 0; step < labels.length; step++) {
    const index = (from + step) % labels.length;
    if (labels[index]!.toLocaleLowerCase('vi').startsWith(query)) return index;
  }
  return -1;
}

/** Danh sách mở xuống hay lên, và cao bao nhiêu, theo phần màn hình không bị thanh trên và thanh dưới che. */
export function placeMenu(button: { top: number; bottom: number }, view: { top: number; bottom: number }): { up: boolean; maxHeight: number } {
  const below = view.bottom - button.bottom - 12;
  const above = button.top - view.top - 12;
  const up = below < 320 && above > below;
  return { up, maxHeight: Math.min(Math.max(Math.floor(up ? above : below), 144), 320) };
}
