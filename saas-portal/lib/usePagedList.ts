import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { listSearch, readList, type ListState } from './pagination';
import { anchorOf, restoreAnchor, type Anchor } from './returnSpot';

interface Options<F extends string, P> {
  /** Các mục lọc; mục đầu là mặc định. Khai báo ngoài component để không đổi mỗi lần vẽ. */
  filters: readonly F[];
  /** Bọc bằng useCallback: đổi hàm là tải lại. */
  fetchPage: (state: ListState<F>) => Promise<P>;
  /** Tự tải lại sau mỗi khoảng này; 0 là không. */
  refreshMs?: number;
}

/** Danh sách quản trị có bộ lọc và số trang. Dùng cùng `components/ui/Pagination`. */
export function usePagedList<F extends string, P extends { page: number }>({ filters, fetchPage, refreshMs = 0 }: Options<F, P>) {
  // Đọc sau khi gắn vào trang: máy chủ không biết phần ?loc=…&trang=…
  const [state, setState] = useState<ListState<F>>();
  const [data, setData] = useState<P>();
  const [error, setError] = useState<unknown>();
  const [stale, setStale] = useState(false);
  const latest = useRef(0);
  const current = useRef<() => Promise<void>>(async () => {});
  const top = useRef<HTMLDivElement>(null);
  const anchor = useRef<Anchor>(undefined);
  const [returned, setReturned] = useState(0);

  useEffect(() => setState(readList(window.location.search, filters)), [filters]);

  const place = useCallback(
    (next: ListState<F>) => {
      setState(next);
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${listSearch(next, filters)}`);
    },
    [filters],
  );

  const load = useCallback(async () => {
    if (!state) return;
    const ticket = ++latest.current;
    try {
      const p = await fetchPage(state);
      // Đổi bộ lọc hay trang giữa chừng thì bỏ kết quả cũ.
      if (ticket !== latest.current) return;
      setData(p);
      setError(undefined);
      // Danh sách ngắn lại (vừa xử lý hết trang cuối): theo trang máy chủ trả về.
      if (p.page < state.page) place({ ...state, page: p.page });
    } catch (e) {
      if (ticket !== latest.current) return;
      setError(e);
    }
    setStale(false);
  }, [state, fetchPage, place]);

  useLayoutEffect(() => {
    current.current = load;
    return () => {
      latest.current++;
    };
  }, [load]);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    if (!refreshMs) return;
    const timer = setInterval(() => void load(), refreshMs);
    return () => clearInterval(timer);
  }, [load, refreshMs]);

  /** Tải lại đúng bộ lọc và trang đang xem, kể cả khi gọi sau một lệnh đang chờ. */
  const reload = useCallback(() => current.current(), []);

  /** Đổi bộ lọc, từ tìm hay số dòng thì về trang 1. */
  function change(patch: Partial<ListState<F>>) {
    if (!state) return;
    const next = { ...state, page: 1, ...patch };
    if (next.filter !== state.filter || next.q !== state.q) setData(undefined);
    setError(undefined);
    setStale(true);
    place(next);
  }

  function goTo(page: number) {
    change({ page });
    top.current?.scrollIntoView({ block: 'start' });
  }

  /** Màn mở chi tiết ngay tại chỗ: gọi `leave` khi mở, `comeBack` cùng lúc với đóng, để về đúng dòng đang xem. */
  const leave = (row: Element) => {
    anchor.current = anchorOf(row);
  };
  const comeBack = () => setReturned((n) => n + 1);
  useLayoutEffect(() => {
    if (returned && anchor.current) restoreAnchor(anchor.current);
    anchor.current = undefined;
  }, [returned]);

  return { filter: state?.filter ?? filters[0]!, q: state?.q ?? '', data, setData, error, setError, stale, top, reload, change, goTo, leave, comeBack };
}
