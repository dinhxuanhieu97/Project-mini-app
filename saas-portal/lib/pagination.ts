import { PAGE_SIZES } from '@saas/schema';

const CELLS = 7;

/** Các ô của thanh phân trang. Trên 7 trang thì luôn đủ 7 ô, để nút không xê dịch khi chuyển trang. */
export function pageCells(page: number, pages: number): (number | '…')[] {
  const run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  if (pages <= CELLS) return run(1, pages);
  if (page <= 4) return [...run(1, 5), '…', pages];
  if (page >= pages - 3) return [1, '…', ...run(pages - 4, pages)];
  return [1, '…', page - 1, page, page + 1, '…', pages];
}

export function pageRange(page: number, size: number, total: number) {
  return { first: total ? (page - 1) * size + 1 : 0, last: Math.min(page * size, total), pages: Math.max(1, Math.ceil(total / size)) };
}

/** Trang và số dòng mỗi trang trên địa chỉ (`?trang=`, `?dong=`); giá trị sai thì về mặc định. */
export function readPaging(p: URLSearchParams): { page: number; size: number } {
  const page = Number(p.get('trang'));
  const size = Number(p.get('dong'));
  return { page: Number.isInteger(page) && page > 0 ? page : 1, size: (PAGE_SIZES as readonly number[]).includes(size) ? size : PAGE_SIZES[0] };
}

export const pagingParams = ({ page, size }: { page: number; size: number }): Record<string, string> => ({
  ...(page > 1 ? { trang: String(page) } : {}),
  ...(size !== PAGE_SIZES[0] ? { dong: String(size) } : {}),
});

export interface ListState<F extends string> {
  filter: F;
  q: string;
  page: number;
  size: number;
}

/** Bộ lọc, từ tìm và trang nằm trên địa chỉ để tải lại vẫn đúng chỗ. Mục đầu của `filters` là mặc định. */
export function readList<F extends string>(search: string, filters: readonly F[]): ListState<F> {
  const p = new URLSearchParams(search);
  const filter = p.get('loc') as F;
  return { filter: filters.includes(filter) ? filter : filters[0]!, q: (p.get('tim') ?? '').slice(0, 80), ...readPaging(p) };
}

export function listSearch<F extends string>({ filter, q, ...paging }: ListState<F>, filters: readonly F[]): string {
  const p = new URLSearchParams({ ...(filter !== filters[0] ? { loc: filter } : {}), ...(q ? { tim: q } : {}), ...pagingParams(paging) });
  return p.size ? `?${p}` : '';
}
