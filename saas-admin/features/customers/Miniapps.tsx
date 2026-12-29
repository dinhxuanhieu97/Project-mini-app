'use client';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useData, useSession } from '../../lib/client';
import { useFormat } from '../../lib/i18n/provider';
import { Button, Field } from '../../components/ui/Controls';
import { Filters, Heading, Panel, StatusBadge, Table, useFilters, type Column, type Page } from '../../components/ui/List';
import { spots } from './shared';

export const supportStates = ['need_help', 'helping', 'ok'] as const;
const filters = ['all', 'new', ...supportStates] as const;
type Status = 'new' | (typeof supportStates)[number];
export type Miniapp = { id: string; name: string; publishedAt: string; status: Status; assignee: string | null };
type Row = Miniapp & { missing: number };
type Results = Page<Row> & { counts: Record<Status, number> };

export function SupportStatus({ status }: { status: Status }) {
  const t = useTranslations('miniapps');
  const tones = { new: 'info', need_help: 'warning', helping: 'neutral', ok: 'success' } as const;
  return <StatusBadge tone={tones[status]}>{t(status)}</StatusBadge>;
}

export function Miniapps() {
  const { me } = useSession();
  const t = useTranslations();
  const { time, number } = useFormat();
  const { page, params, change } = useFilters();
  const status = filters.find((key) => key === params.get('status')) ?? 'all';
  const href = '/miniapps' + (params.size ? '?' + params : '');
  const spot = spots.miniapps;
  const returning = spot?.actor === me.id && spot.href === href ? spot : undefined;
  const [q, setQ] = useState(returning?.q ?? '');
  const [search, setSearch] = useState(q);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(q), 180);
    return () => clearTimeout(timer);
  }, [q]);
  const query = new URLSearchParams({ page: String(page) });
  if (status !== 'all') query.set('status', status);
  if (search) query.set('q', search);
  const { data, error, reload } = useData<Results>(q === search ? 'miniapps?' + query : null);
  useLayoutEffect(() => {
    if (!data || !returning) return;
    const link = document.getElementById('row-' + returning.id);
    link?.focus({ preventScroll: true });
    link?.scrollIntoView({ block: 'center' });
    delete spots.miniapps;
  }, [data]);
  const counts = data && { ...data.counts, all: Object.values(data.counts).reduce((sum, n) => sum + n, 0) };
  const cols: Column<Row>[] = [
    { label: t('customers.shops'), wide: true, cell: (r) => <strong>{r.name}</strong> },
    { label: t('miniapps.published'), cell: (r) => time(r.publishedAt) },
    { label: t('miniapps.checks'), cell: (r) => r.missing
      ? <StatusBadge tone="warning">{t('miniapps.missing', { n: r.missing })}</StatusBadge>
      : <StatusBadge tone="success">{t('miniapps.complete')}</StatusBadge> },
    { label: t('common.status'), cell: (r) => (
      <div className="grid justify-items-start gap-1">
        <SupportStatus status={r.status} />
        {r.assignee && <span className="text-muted">{r.assignee}</span>}
      </div>
    ) },
    { label: t('common.action'), cell: (r) => (
      <Link href={'/miniapps/' + r.id} id={'row-' + r.id} aria-label={t('customers.detail') + ' · ' + r.name}
        onClick={() => { spots.miniapps = { actor: me.id, id: r.id, href, q }; }}
        className="inline-flex min-h-11 items-center rounded-control bg-primary-soft px-3 font-semibold text-primary hover:bg-primary hover:text-surface">
        {t('customers.detail')} →
      </Link>
    ) },
  ];
  return (
    <>
      <Heading title={t('miniapps.title')} detail={t('miniapps.intro')} />
      <Panel>
        <Filters>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('common.status')}>
            {filters.map((key) => (
              <Button key={key} aria-pressed={key === status} tone={key === status ? 'primary' : 'plain'}
                onClick={() => change({ status: key === 'all' ? '' : key })}>
                {key === 'all' ? t('customers.all') : t(`miniapps.${key}`)}
                <span className="tabular-nums">{counts ? number(counts[key]) : '—'}</span>
              </Button>
            ))}
          </div>
          <div className="w-full sm:w-72">
            <Field type="search" label={t('miniapps.search')} placeholder={t('customers.shopHint')} maxLength={254}
              autoComplete="off" value={q} onChange={(e) => {
                setQ(e.target.value);
                if (page !== 1) change({});
              }} />
          </div>
        </Filters>
        <Table cols={cols} data={data} error={error} reload={reload}
          empty={q || status !== 'all' ? t('miniapps.noMatch') : t('miniapps.empty')} />
      </Panel>
    </>
  );
}
