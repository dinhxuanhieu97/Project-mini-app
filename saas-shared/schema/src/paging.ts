/** Số dòng mỗi trang của các danh sách quản trị; số đầu là mặc định. */
export const PAGE_SIZES = [20, 50, 100] as const;

export interface Paged<T> {
  items: T[];
  /** Trang thật sự trả về: số trang gửi lên vượt quá thì là trang cuối. */
  page: number;
  size: number;
  /** Tổng số dòng khớp bộ lọc, ở mọi trang. */
  total: number;
}
