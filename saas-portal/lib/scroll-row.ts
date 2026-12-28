/** Kích thước của một hàng cuộn ngang, đọc thẳng từ phần tử. */
export interface RowBox {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
}

const farthest = (row: Pick<RowBox, 'clientWidth' | 'scrollWidth'>) => Math.max(0, row.scrollWidth - row.clientWidth);

/** Chỗ cuộn để một mục nằm giữa hàng, không vượt quá hai đầu. */
export const centerOf = (row: RowBox, item: { offsetLeft: number; offsetWidth: number }) =>
  Math.max(0, Math.min(item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2, farthest(row)));

/** Phía nào còn mục nằm ngoài khung. Chừa 1px vì trình duyệt làm tròn chỗ cuộn. */
export const hiddenSides = (row: RowBox) => ({ left: row.scrollLeft > 1, right: row.scrollLeft < farthest(row) - 1 });

/**
 * Hàng còn đứng ở chỗ nó tự cuộn tới (`placed`), tức người dùng chưa vuốt đi chỗ khác.
 * Hàng rộng ra thì trình duyệt tự kéo chỗ cuộn về đầu mút mới, đó không phải người dùng vuốt.
 */
export const stillPlaced = (row: RowBox, placed: number) => Math.abs(row.scrollLeft - Math.min(placed, farthest(row))) <= 1;
