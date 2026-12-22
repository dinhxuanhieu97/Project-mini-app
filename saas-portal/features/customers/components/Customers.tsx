'use client';
import { CUSTOMER_TABS, type CustomerOverview, type CustomerPage, type CustomerSort, type CustomerSummary } from '@saas/schema';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { api } from '../../../lib/client';
import { anchorOf, peekSpot, restoreAnchor, saveSpot, settleSpot } from '../../../lib/returnSpot';
import { useWide } from '../../../lib/useWide';
import { useShop } from '../../../components/layout/Shell';
import { Icon } from '../../../components/ui/IconButton';
import { InputIcon } from '../../../components/ui/InputIcon';
import { Pagination } from '../../../components/ui/Pagination';
import { SelectMenu } from '../../../components/ui/SelectMenu';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { DEFAULT_FILTER, SORT_OPTIONS, TAB_HELP, TAB_LABELS, daysAgo, emptyCustomers, exportLabel, initial, listQuery, nextSort, readFilter, shareText, showPhone, viDay, visitText, vnd, type CustomerFilter } from '../lib/customers';
import { CustomerInsights } from './CustomerInsights';

const BASE = '/api/proxy/manage/customers';
const SEARCH_WAIT_MS = 300;

/** Phần giữ lại khi mở một khách, để quay lại thì hiện ngay. */
interface Kept {
  filter: CustomerFilter;
  page?: CustomerPage;
  overview?: CustomerOverview;
}

const apiQuery = ({ tab, q, sort, dir }: CustomerFilter, paging?: { page: number; size: number }) =>
  new URLSearchParams({ tab, sort, dir, ...(q ? { q } : {}), ...(paging ? { page: String(paging.page), size: String(paging.size) } : {}) });

function Tags({ tags }: { tags: string[] }) {
  if (!tags.length) return null;
  return (
    <span className="customer-tags">
      {tags.map((t) => (
        <span key={t} className="customer-tag">{t}</span>
      ))}
    </span>
  );
}

const lastTitle = (c: CustomerSummary) => (c.lastAt ? viDay(c.lastAt) : undefined);

/** Tiêu đề cột bấm để sắp; mũi tên luôn hiện để biết cột nào bấm được. */
function SortHeader({ by, filter, num, onSort, children }: { by: CustomerSort; filter: CustomerFilter; num?: boolean; onSort: (by: CustomerSort) => void; children: ReactNode }) {
  const on = filter.sort === by;
  return (
    <th scope="col" className={num ? 'num' : undefined} aria-sort={on ? (filter.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      <button type="button" className={`sort-head${num ? ' sort-head--num' : ''}`} onClick={() => onSort(by)}>
        {children}
        <Icon icon={on ? (filter.dir === 'asc' ? 'up' : 'down') : 'sort'} />
      </button>
    </th>
  );
}

const CallLink = ({ c }: { c: CustomerSummary }) =>
  c.phone && (
    <a className="customer-call" href={`tel:${c.phone}`} aria-label={`Gọi ${c.name}`} title={`Gọi ${showPhone(c.phone)}`}>
      <Icon icon="phone" />
    </a>
  );

export function Customers() {
  const { shop, userId } = useShop();
  const router = useRouter();
  const m = shop.id;
  const wide = useWide();
  const spotKey = `${userId}:${m}`;
  const [kept] = useState(() => peekSpot<Kept>(spotKey));
  // Đọc sau khi gắn vào trang: máy chủ không biết phần ?muc=…&tim=…
  const [filter, setFilter] = useState<CustomerFilter | undefined>(kept?.data.filter);
  const [search, setSearch] = useState(kept?.data.filter.q ?? '');
  const [page, setPage] = useState<CustomerPage | undefined>(kept?.data.page);
  const overview = useRef(kept?.data.overview);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState<'export'>();
  const [actionError, setActionError] = useState<unknown>();
  const [done, setDone] = useState<string>();
  const latest = useRef(0);
  const listTop = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (kept) restoreAnchor(kept.anchor);
    settleSpot();
  }, [kept]);

  useEffect(() => {
    if (kept) return;
    const f = readFilter(window.location.search);
    setFilter(f);
    setSearch(f.q);
  }, [kept]);

  const load = useCallback(async () => {
    if (!filter) return;
    const ticket = ++latest.current;
    setError(undefined);
    try {
      const p = await api<CustomerPage>(`${BASE}?${apiQuery(filter, filter)}`, { merchantId: m });
      // Đổi mục hoặc gõ tiếp giữa chừng thì bỏ kết quả cũ.
      if (ticket !== latest.current) return;
      setPage(p);
    } catch (e) {
      if (ticket !== latest.current) return;
      setPage(undefined);
      setError(e);
    }
    setStale(false);
  }, [filter, m]);

  useEffect(() => {
    void load();
  }, [load]);

  const change = useCallback((next: CustomerFilter) => {
    setFilter(next);
    setStale(true);
    setActionError(undefined);
    setDone(undefined);
    window.history.replaceState(window.history.state, '', `/customers${listQuery(next)}`);
  }, []);

  useEffect(() => {
    const q = search.trim();
    if (!filter || q === filter.q) return;
    const timer = setTimeout(() => change({ ...filter, q, page: 1 }), SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [search, filter, change]);

  async function exportFile() {
    if (!filter || !page) return;
    const count = page.counts[filter.tab];
    setBusy('export');
    setActionError(undefined);
    setDone(undefined);
    try {
      const res = await fetch(`${BASE}/export?${apiQuery(filter)}`, { headers: { 'x-merchant-id': m } });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message ?? `Lỗi ${res.status}`);
      // Dùng blob, không dùng text(): text() bỏ mất dấu BOM và Excel sẽ hiện sai dấu tiếng Việt.
      const url = window.URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = 'khach-hang.csv';
      a.click();
      window.URL.revokeObjectURL(url);
      setDone(`Đã tải ${count.toLocaleString('vi-VN')} khách vào file khach-hang.csv. Mở file bằng Excel.`);
    } catch (e) {
      setActionError(e);
    } finally {
      setBusy(undefined);
    }
  }

  const sortBy = (by: CustomerSort) => filter && change({ ...filter, ...nextSort(filter, by), page: 1 });
  const goTo = (page: number) => {
    if (!filter) return;
    change({ ...filter, page });
    listTop.current?.scrollIntoView({ block: 'start' });
  };
  const back = filter ? listQuery(filter) : '';
  const href = (c: CustomerSummary) => `/customers/${c.id}${back}`;
  /** Bấm vào một khách ở bảng, thẻ hay "Nên gọi lại": nhớ chỗ trước khi chuyển trang. */
  function keepSpot(e: MouseEvent) {
    const el = e.target as Element;
    if (filter && el.closest('[data-row]') && !el.closest('a[href^="tel:"]')) saveSpot(spotKey, anchorOf(el), { filter, page, overview: overview.current } satisfies Kept);
  }
  const total = filter && page ? page.counts[filter.tab] : 0;
  const never = !!page && !!filter && !filter.q && page.counts.all === 0;

  return (
    <div className="stack stack--wide customers" onClickCapture={keepSpot}>
      <h1>Khách hàng</h1>
      <StatusNotice onDismiss={() => setDone(undefined)}>{done}</StatusNotice>
      <ErrorBox error={actionError} />
      {never ? (
        <div className="card muted" role="status">{emptyCustomers('all', '')}</div>
      ) : (
        <>
          <div className="customer-kpis" role="group" aria-label="Nhóm khách, bấm để lọc danh sách">
            {CUSTOMER_TABS.map((t) => (
              <button key={t} type="button" className="customer-kpi" aria-pressed={filter?.tab === t} onClick={() => filter && change({ ...filter, q: search.trim(), tab: t, page: 1 })}>
                <span className="customer-kpi__label">{TAB_LABELS[t]}</span>
                <span className="customer-kpi__value">
                  {page ? page.counts[t].toLocaleString('vi-VN') : '…'}
                  {page && t !== 'all' && <small>{shareText(page.counts[t], page.counts.all)}</small>}
                </span>
                <span className="customer-kpi__help">{TAB_HELP[t]}</span>
              </button>
            ))}
          </div>
          <div className="customers__body">
            <CustomerInsights merchantId={m} open={wide} kept={overview} href={(c) => `/customers/${c.id}${back}`} onSeeAll={() => { setSearch(''); change({ ...DEFAULT_FILTER, size: filter?.size ?? DEFAULT_FILTER.size, tab: 'lapsed', sort: 'spent' }); }} />
            <section ref={listTop} className="customers__main" aria-label="Danh sách khách">
              <div className="customers__tools">
                <div className="field customers__search" role="search">
                  <label htmlFor="customer-search" className="sr-only">Tìm khách theo tên, số điện thoại hoặc nhãn</label>
                  <InputIcon icon="search">
                    <input id="customer-search" type="search" value={search} maxLength={80} autoComplete="off" placeholder="Tìm tên, số điện thoại hoặc nhãn" onChange={(e) => setSearch(e.target.value)} />
                  </InputIcon>
                </div>
                {!wide && filter && (
                  <div className="customers__sort">
                    <SelectMenu
                      label="Sắp xếp" hideLabel options={SORT_OPTIONS} value={`${filter.sort}.${filter.dir}`}
                      onChange={(v) => { const [sort, dir] = v.split('.') as [CustomerSort, CustomerFilter['dir']]; change({ ...filter, sort, dir, page: 1 }); }}
                    />
                  </div>
                )}
                {shop.role !== 'STAFF' && total > 0 && (
                  <button type="button" className="btn btn--ghost customers__export" disabled={!!busy || stale} onClick={() => void exportFile()}>
                    <Icon icon="download" /> {busy === 'export' ? 'Đang tải…' : exportLabel(total)}
                  </button>
                )}
              </div>
              {error ? (
                <LoadError error={error} onRetry={() => void load()} />
              ) : !page || !filter ? (
                <div className="customers__loading" role="status">
                  <span className="sr-only">Đang tải khách hàng…</span>
                  {[0, 1, 2, 3, 4, 5].map((n) => <span key={n} aria-hidden="true" />)}
                </div>
              ) : !page.items.length ? (
                <div className="card customers__empty" role="status">
                  <p>{stale ? 'Đang tìm…' : emptyCustomers(filter.tab, filter.q)}</p>
                  {!stale && (
                    <button type="button" className="btn btn--ghost" onClick={() => { setSearch(''); change(DEFAULT_FILTER); }}>Xem tất cả khách</button>
                  )}
                </div>
              ) : wide ? (
                <div className="card customers__table" aria-busy={stale}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">Khách</th>
                        <th scope="col">Số điện thoại</th>
                        <SortHeader by="visits" filter={filter} onSort={sortBy}>Đã hoàn thành</SortHeader>
                        <SortHeader by="spent" filter={filter} num onSort={sortBy}>Tổng đã mua</SortHeader>
                        <SortHeader by="recent" filter={filter} onSort={sortBy}>Lần gần nhất</SortHeader>
                        <th scope="col"><span className="sr-only">Gọi</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {page.items.map((c) => (
                        // Bấm đâu trên dòng cũng mở; bàn phím và trình đọc màn hình dùng liên kết ở tên.
                        <tr key={c.id} data-row={c.id} onClick={(e) => !(e.target as Element).closest('a') && router.push(href(c))}>
                          <td>
                            <div className="customers__who">
                              <span className="customer-avatar" aria-hidden="true">{initial(c.name)}</span>
                              <span>
                                <Link href={href(c)}>{c.name}</Link>
                                <Tags tags={c.tags} />
                              </span>
                            </div>
                          </td>
                          <td className="customers__nowrap">{showPhone(c.phone)}</td>
                          <td className={`customers__nowrap${c.orderCount + c.bookingCount ? '' : ' customers__none'}`}>{visitText(c)}</td>
                          <td className={`num${c.spent ? ' customers__spent' : ' customers__none'}`}>{vnd(c.spent)}</td>
                          <td className="customers__nowrap" title={lastTitle(c)}>{daysAgo(c.lastAt)}</td>
                          <td className="customers__call"><CallLink c={c} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ul className="list" aria-busy={stale}>
                  {page.items.map((c) => (
                    <li key={c.id} data-row={c.id} className="card customer-card">
                      <span className="customer-avatar" aria-hidden="true">{initial(c.name)}</span>
                      <div className="customer-card__text">
                        <Link href={href(c)}>{c.name}</Link>
                        <span>{showPhone(c.phone)}</span>
                        <span className="customer-card__facts">{c.spent > 0 && <strong>{vnd(c.spent)}</strong>} {visitText(c)} · {daysAgo(c.lastAt)}</span>
                        <Tags tags={c.tags} />
                      </div>
                      <CallLink c={c} />
                    </li>
                  ))}
                </ul>
              )}
              {page && filter && (
                <Pagination
                  page={page.page} size={page.size} total={page.total} noun="khách" disabled={!!busy || stale}
                  onPage={goTo} onSize={(size) => change({ ...filter, size, page: 1 })}
                />
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
