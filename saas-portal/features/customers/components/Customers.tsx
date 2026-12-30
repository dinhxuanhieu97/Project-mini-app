'use client';
import { CUSTOMER_TABS, type CustomerOverview, type CustomerPage, type CustomerSort, type CustomerSummary } from '@saas/schema';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import type { Format } from '../../../lib/i18n/format';
import { useFormat } from '../../../lib/i18n/provider';
import { api, failMessage } from '../../../lib/client';
import { anchorOf, peekSpot, restoreAnchor, saveSpot, settleSpot } from '../../../lib/returnSpot';
import { useWide } from '../../../lib/useWide';
import { useShop } from '../../../components/layout/Shell';
import { LockedButton } from '../../entitlements/components/FeatureLock';
import { Icon } from '../../../components/ui/IconButton';
import { InputIcon } from '../../../components/ui/InputIcon';
import { Pagination } from '../../../components/ui/Pagination';
import { SelectMenu } from '../../../components/ui/SelectMenu';
import { ErrorBox, LoadError, StatusNotice } from '../../../components/ui/ui';
import { DEFAULT_FILTER, daysAgo, emptyCustomers, exportLabel, initial, listQuery, nextSort, readFilter, shareText, showPhone, sortOptions, tabHelp, tabLabel, visitDay, visitText, type CustomerFilter } from '../lib/customers';
import { CustomerInsights } from './CustomerInsights';
import { Loading } from '../../../components/ui/Loading';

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

const lastTitle = (c: CustomerSummary, format: Format) => (c.lastAt ? visitDay(c.lastAt, format) : undefined);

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

function CallLink({ c }: { c: CustomerSummary }) {
  const t = useTranslations('customers');
  return (
    c.phone && (
      <a className="customer-call" href={`tel:${c.phone}`} aria-label={t('callName', { name: c.name })} title={t('callPhone', { phone: showPhone(c.phone, t) })}>
        <Icon icon="phone" />
      </a>
    )
  );
}

export function Customers() {
  const { shop, userId, features, lockReasons } = useShop();
  const lock = useTranslations('common.lock');
  const router = useRouter();
  const t = useTranslations('customers');
  const format = useFormat();
  const { vnd } = format;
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
      if (!res.ok) throw new Error(failMessage(res.status, await res.json().catch(() => ({}))) ?? t('list.exportFailed', { status: res.status }));
      // Dùng blob, không dùng text(): text() bỏ mất dấu BOM và Excel sẽ hiện sai dấu tiếng Việt.
      const url = window.URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = 'khach-hang.csv';
      a.click();
      window.URL.revokeObjectURL(url);
      setDone(t('list.exported', { n: count }));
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
      <h1>{t('title')}</h1>
      <StatusNotice onDismiss={() => setDone(undefined)}>{done}</StatusNotice>
      <ErrorBox error={actionError} />
      {never ? (
        <div className="card muted" role="status">{emptyCustomers('all', '', t)}</div>
      ) : (
        <>
          <div className="customer-kpis" role="group" aria-label={t('list.groups')}>
            {CUSTOMER_TABS.map((tab) => (
              <button key={tab} type="button" className="customer-kpi" aria-pressed={filter?.tab === tab} onClick={() => filter && change({ ...filter, q: search.trim(), tab, page: 1 })}>
                <span className="customer-kpi__label">{tabLabel(tab, t)}</span>
                <span className="customer-kpi__value">
                  {page ? format.number(page.counts[tab]) : '…'}
                  {page && tab !== 'all' && <small>{shareText(page.counts[tab], page.counts.all, t)}</small>}
                </span>
                <span className="customer-kpi__help">{tabHelp(tab, t)}</span>
              </button>
            ))}
          </div>
          <div className="customers__body">
            <CustomerInsights merchantId={m} open={wide} kept={overview} href={(c) => `/customers/${c.id}${back}`} onSeeAll={() => { setSearch(''); change({ ...DEFAULT_FILTER, size: filter?.size ?? DEFAULT_FILTER.size, tab: 'lapsed', sort: 'spent' }); }} />
            <section ref={listTop} className="customers__main" aria-label={t('list.label')}>
              <div className="customers__tools">
                <div className="field customers__search" role="search">
                  <label htmlFor="customer-search" className="sr-only">{t('list.searchLabel')}</label>
                  <InputIcon icon="search">
                    <input id="customer-search" type="search" value={search} maxLength={80} autoComplete="off" placeholder={t('list.search')} onChange={(e) => setSearch(e.target.value)} />
                  </InputIcon>
                </div>
                {!wide && filter && (
                  <div className="customers__sort">
                    <SelectMenu
                      label={t('list.sort')} hideLabel options={sortOptions(t)} value={`${filter.sort}.${filter.dir}`}
                      onChange={(v) => { const [sort, dir] = v.split('.') as [CustomerSort, CustomerFilter['dir']]; change({ ...filter, sort, dir, page: 1 }); }}
                    />
                  </div>
                )}
                {!features.customers_export && shop.role !== 'STAFF' && (
                  <LockedButton className="btn btn--ghost customers__export" label={lock('customers_export')} reason={lockReasons.customers_export} />
                )}
                {features.customers_export && shop.role !== 'STAFF' && total > 0 && (
                  <button type="button" className="btn btn--ghost customers__export" disabled={!!busy || stale} onClick={() => void exportFile()}>
                    <Icon icon="download" /> {busy === 'export' ? t('list.exporting') : exportLabel(total, t)}
                  </button>
                )}
              </div>
              {error ? (
                <LoadError error={error} onRetry={() => void load()} />
              ) : !page || !filter ? (
                <Loading label={t('list.loading')} />
              ) : !page.items.length ? (
                <div className="card customers__empty" role="status">
                  <p>{stale ? t('list.searching') : emptyCustomers(filter.tab, filter.q, t)}</p>
                  {!stale && (
                    <button type="button" className="btn btn--ghost" onClick={() => { setSearch(''); change(DEFAULT_FILTER); }}>{t('list.seeAll')}</button>
                  )}
                </div>
              ) : wide ? (
                <div className="card customers__table" aria-busy={stale}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">{t('list.colCustomer')}</th>
                        <th scope="col">{t('list.colPhone')}</th>
                        <SortHeader by="visits" filter={filter} onSort={sortBy}>{t('list.colDone')}</SortHeader>
                        <SortHeader by="spent" filter={filter} num onSort={sortBy}>{t('list.colSpent')}</SortHeader>
                        <SortHeader by="recent" filter={filter} onSort={sortBy}>{t('list.colLast')}</SortHeader>
                        <th scope="col"><span className="sr-only">{t('list.colCall')}</span></th>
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
                          <td className="customers__nowrap">{showPhone(c.phone, t)}</td>
                          <td className={`customers__nowrap${c.orderCount + c.bookingCount ? '' : ' customers__none'}`}>{visitText(c, t)}</td>
                          <td className={`num${c.spent ? ' customers__spent' : ' customers__none'}`}>{vnd(c.spent)}</td>
                          <td className="customers__nowrap" title={lastTitle(c, format)}>{daysAgo(c.lastAt, t)}</td>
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
                        <span>{showPhone(c.phone, t)}</span>
                        <span className="customer-card__facts">{c.spent > 0 && <strong>{vnd(c.spent)}</strong>} {visitText(c, t)} · {daysAgo(c.lastAt, t)}</span>
                        <Tags tags={c.tags} />
                      </div>
                      <CallLink c={c} />
                    </li>
                  ))}
                </ul>
              )}
              {page && filter && (
                <Pagination
                  page={page.page} size={page.size} total={page.total} noun="customers" disabled={!!busy || stale}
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
