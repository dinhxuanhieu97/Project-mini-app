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
export function Panel({ children }: { children: ReactNode }) {
  return <section className="min-w-0 rounded-panel border border-line bg-surface shadow-sm">{children}</section>;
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
  tone?: 'success' | 'warning' | 'info' | 'neutral';
}) {
  return (
    <span
      className={
        'inline-block rounded-full px-3 py-1 text-xs font-semibold ' +
        {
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
        <div key={i} className="h-44 rounded-control bg-canvas md:h-16" />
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
export type Column<T> = { label: string; cell: (item: T) => ReactNode; right?: boolean };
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
    <>
      <table className="block w-full table-fixed text-left md:table">
        <thead className="sr-only bg-canvas text-sm text-muted md:not-sr-only md:table-header-group">
          <tr>
            {cols.map((c) => (
              <th key={c.label} scope="col" className={'px-4 py-3 font-semibold ' + (c.right ? 'text-right' : '')}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="grid gap-3 px-3 pb-4 md:table-row-group">
          {data.items.map((item) => (
            <tr
              className="grid gap-3 rounded-card border border-line p-3 hover:bg-primary-soft/40 md:table-row md:border-x-0 md:border-b-0"
              key={item.id}
            >
              {cols.map((c) => (
                <td
                  key={c.label}
                  className={'min-w-0 align-middle md:px-4 md:py-4 ' + (c.right ? 'text-right tabular-nums' : '')}
                >
                  <span aria-hidden className="mb-1 block text-xs font-medium text-muted md:hidden">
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
    </>
  );
}
