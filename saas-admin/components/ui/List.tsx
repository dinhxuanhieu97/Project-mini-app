'use client';
import { useTranslations } from 'use-intl';
import { useSearchParams } from 'next/navigation';
import { type ReactNode } from 'react';
import { Button } from './Controls';
import { Icon } from './Icon';
export function useFilters() {
  const params = useSearchParams();
  const page = Math.max(1, Math.min(1000000, Math.trunc(Number(params.get('page')) || 1)));
  function change(fields: Record<string, string>) {
    const p = new URLSearchParams(params);
    p.delete('page');
    for (const [k, v] of Object.entries(fields)) v ? p.set(k, v) : p.delete(k);
    history.pushState(null, '', location.pathname + (p.size ? '?' + p : ''));
  }
  return { page, params, change };
}
export function Heading({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-1 text-muted">{detail}</p>
      </div>
      {children}
    </div>
  );
}
/** Có `title` thì khối tự có tiêu đề và lề, dùng cho khối biểu mẫu; không có thì nội dung tự lo lề, như bảng. */
export function Panel({ title, detail, children }: { title?: string; detail?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-panel border border-line bg-surface shadow-sm">
      {title ? (
        <>
          <div className="px-4 pt-4 sm:px-6 sm:pt-5">
            <h2 className="text-lg font-bold">{title}</h2>
            {detail && <p className="mt-1 text-muted">{detail}</p>}
          </div>
          <div className="px-4 pb-4 sm:px-6 sm:pb-5">{children}</div>
        </>
      ) : (
        children
      )}
    </section>
  );
}
export function Filters({
  children,
  search,
  placeholder,
}: {
  children?: ReactNode;
  search?: (s: string) => void;
  placeholder?: string;
}) {
  const t = useTranslations();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-4">
      {children}
      {search && (
        <div className="relative w-full sm:w-72">
          <span className="absolute top-3 left-3 text-muted">
            <Icon name="search" />
          </span>
          <input
            type="search"
            aria-label={t('common.search')}
            placeholder={placeholder}
            className="pl-10"
            onChange={(e) => search(e.target.value)}
          />
        </div>
      )}
    </div>
  );
}
export function StatusBadge({
  children,
  tone = 'info',
}: {
  children: ReactNode;
  tone?: 'success' | 'warning' | 'info' | 'neutral' | 'danger';
}) {
  return (
    <span
      className={
        'inline-block shrink-0 rounded-full px-3 py-1 text-xs font-semibold ' +
        {
          danger: 'bg-danger/5 text-danger',
          success: 'bg-success-soft text-success',
          warning: 'bg-warning-soft text-warning',
          info: 'bg-primary-soft text-primary',
          neutral: 'bg-canvas text-muted',
        }[tone]
      }
    >
      {children}
    </span>
  );
}
export function EmptyState({ message }: { message: string }) {
  return (
    <div role="status" className="grid min-h-56 place-content-center justify-items-center gap-3 p-6 text-center text-muted">
      <Icon name="search" />
      {message}
    </div>
  );
}
export function ErrorState({ error, reload }: { error: Error; reload: () => void }) {
  const t = useTranslations();
  return (
    <div role="alert" className="grid min-h-56 place-content-center justify-items-center gap-4 p-6 text-center">
      <p className="text-danger">{error.message}</p>
      <Button tone="plain" onClick={reload}>
        <Icon name="reload" />
        {t('common.retry')}
      </Button>
    </div>
  );
}
export function Skeleton() {
  const t = useTranslations();
  return (
    <div role="status" aria-label={t('common.loading')} className="grid animate-pulse gap-3 p-4">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-44 rounded-control bg-canvas sm:h-32 xl:h-16" />
      ))}
    </div>
  );
}
export type Page<T> = { items: T[]; total: number; page: number; size: number };
export function Pagination({ total, page, size }: { total: number; page: number; size: number }) {
  const t = useTranslations();
  const { change } = useFilters(),
    last = Math.ceil(total / size);
  if (!last) return null;
  const pages = [...new Set([1, page - 1, page, page + 1, last].filter((n) => n > 0 && n <= last))];
  return (
    <nav
      aria-label={t('common.pages')}
      className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-4 text-muted"
    >
      <span>
        {(page - 1) * size + 1}–{Math.min(total, page * size)} / {total}
      </span>
      <div className="flex flex-wrap items-center gap-1">
        {pages.map((n, i) => (
          <span className="flex items-center gap-1" key={n}>
            {i > 0 && n > pages[i - 1]! + 1 && '…'}
            <Button
              aria-label={t('common.page', { n })}
              aria-current={page === n ? 'page' : undefined}
              tone={page === n ? 'soft' : 'quiet'}
              onClick={() => {
                change({ page: String(n) });
                window.scrollTo(0, 0);
              }}
            >
              {n}
            </Button>
          </span>
        ))}
      </div>
    </nav>
  );
}
export type Column<T> = { label: string; cell: (item: T) => ReactNode; right?: boolean; /** Cột tên và email: rộng hơn để email không rớt một chữ xuống dòng. */ wide?: boolean };
/**
 * Bày theo bề ngang của khung chứ không theo màn hình, vì thanh bên chiếm chỗ: rộng thì bảng, cỡ tablet thì thẻ hai cột
 * với cột cuối (thao tác) nằm bên phải, điện thoại thì thẻ một cột.
 */
export function Table<T extends { id: string }>({
  cols,
  data,
  empty,
  error,
  reload,
}: {
  cols: Column<T>[];
  data?: Page<T>;
  empty: string;
  error?: Error;
  reload: () => void;
}) {
  if (error) return <ErrorState error={error} reload={reload} />;
  if (!data) return <Skeleton />;
  if (!data.items.length) return <EmptyState message={empty} />;
  return (
    <div className="@container">
      <table className="block w-full table-fixed text-left @4xl:table">
        <thead className="sr-only bg-canvas text-sm text-muted @4xl:not-sr-only @4xl:table-header-group">
          <tr>
            {cols.map((c) => (
              <th key={c.label} scope="col" className={'px-4 py-3 font-semibold ' + (c.right ? 'text-right ' : '') + (c.wide ? '@4xl:w-[27%]' : '')}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="grid gap-3 px-3 pb-4 @4xl:table-row-group">
          {data.items.map((item) => (
            <tr
              className="grid gap-3 rounded-card border border-line p-3 hover:bg-primary-soft/40 @lg:grid-cols-[1fr_1fr_minmax(0,11rem)] @lg:gap-x-4 @lg:p-4 @4xl:table-row @4xl:border-x-0 @4xl:border-b-0"
              key={item.id}
            >
              {cols.map((c, i) => (
                <td
                  key={c.label}
                  className={
                    'min-w-0 align-middle @4xl:px-4 @4xl:py-4 ' +
                    (c.right ? 'tabular-nums @4xl:text-right ' : '') +
                    (i === cols.length - 1
                      ? '@lg:col-start-3 @lg:row-span-2 @lg:row-start-1 @lg:self-center @lg:text-right @4xl:text-left'
                      : '')
                  }
                >
                  <span aria-hidden className={'mb-1 block text-xs font-medium text-muted @4xl:hidden' + (i === cols.length - 1 ? ' @lg:hidden' : '')}>
                    {c.label}
                  </span>
                  {c.cell(item)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <Pagination {...data} />
    </div>
  );
}
