'use client';
import Link from 'next/link';
import { useEffect, useState, useLayoutEffect } from 'react';
import { useLocale, useTranslations } from 'use-intl';
import { api, useSession } from '../../lib/client';
import { useFormat } from '../../lib/i18n/provider';
import { Filters, Heading, Panel, Table, useFilters, type Page, type Column } from '../../components/ui/List';
import { Button, Field, Label } from '../../components/ui/Controls';
import { type Kind, type User, type Shop, Plan, UserStatus, ShopStatus, LastSeen, spots } from './shared';

type Row = (User & { shopCount: number }) | (Shop & { owners: string[] });
type Results = Page<Row> & { plans: { key: string; name: string }[] };
export function Directory({ kind }: { kind: Kind }) {
  const t = useTranslations('customers'),
    common = useTranslations('common');
  const locale = useLocale();
  const { me } = useSession();
  const { time } = useFormat();
  const { page, params, change } = useFilters();
  const users = kind === 'users';
  const href = '/' + kind + (params.size ? '?' + params.toString() : '');
  const spot = spots[kind];
  const returning = spot?.actor === me.id && spot.href === href ? spot : undefined;
  const [q, setQ] = useState(returning?.q ?? '');
  const [retry, reload] = useState(0);
  const [state, set] = useState<{ key: string; data?: Results; error?: Error }>();
  const key = JSON.stringify([href, q, retry, locale]);
  const { data, error } = state?.key === key ? state : { data: undefined, error: undefined };
  const flags = users ? (['unverified', 'disabled', 'noShop', 'inactive'] as const) : (['expiring'] as const);
  const get = (k: string) => params.get(k) || undefined;
  useEffect(() => {
    let active = true;
    const payload = {
      q,
      page,
      plan: get('plan'),
      ...Object.fromEntries(flags.filter((k) => get(k) === '1').map((k) => [k, true])),
      ...(users
        ? { from: get('from'), to: get('to') }
        : { status: get('status'), published: get('published') ? get('published') === '1' : undefined }),
    };
    const timer = setTimeout(
      () => {
        api<Results>(kind + '/search', payload).then(
          (data) => {
            if (active) set({ key, data });
          },
          (error) => {
            if (active) set({ key, error });
          },
        );
      },
      q ? 180 : 0,
    );
    return () => {
      clearTimeout(timer);
      active = false;
    };
  }, [key]);
  useLayoutEffect(() => {
    if (!data || !returning) return;
    const link = document.getElementById('row-' + returning.id);
    if (link) {
      link.focus({ preventScroll: true });
      link.scrollIntoView({ block: 'center' });
    }
    delete spots[kind];
  }, [data]);
  const plans = state?.data?.plans ?? [];
  const remember = (id: string) => {
    spots[kind] = { actor: me.id, href, q, id };
  };
  const cols: Column<Row>[] = [
    {
      label: t(kind),
      cell: (r) => (
        <>
          <strong>{r.name}</strong>
          <p className="text-sm text-muted">{'email' in r ? r.email : r.owners.join(', ')}</p>
        </>
      ),
    },
    {
      label: common('status'),
      cell: (r) => ('email' in r ? <UserStatus user={r} /> : <ShopStatus status={r.status} />),
    },
    {
      label: users ? t('registered') : t('publication'),
      cell: (r) =>
        'email' in r ? (
          <>
            {time(r.createdAt)}
            <p className="text-sm text-muted">{t(r.verified ? 'verified' : 'unverified')}</p>
          </>
        ) : (
          t(r.published ? 'published' : 'draft')
        ),
    },
    ...(users
      ? [{ label: t('lastSeen'), cell: (r: Row) => <LastSeen at={(r as User).lastSeenAt} /> }]
      : []),
    {
      label: t('plan'),
      cell: (r) => (
        <>
          <Plan item={r} />
          <p className="text-sm text-muted">
            {'email' in r ? t('shops') + ' · ' + r.shopCount : r.expiresAt ? time(r.expiresAt) : t('forever')}
          </p>
        </>
      ),
    },
    {
      label: common('action'),
      cell: (r) => (
        <Link
          className="inline-flex min-h-11 items-center rounded-control bg-primary-soft px-3 font-semibold text-primary hover:bg-primary hover:text-surface"
          href={'/' + kind + '/' + r.id}
          id={'row-' + r.id}
          onClick={() => remember(r.id)}
          aria-label={t('detail') + ' · ' + r.name}
        >
          {t('detail')} →
        </Link>
      ),
    },
  ];
  return (
    <>
      <Heading title={t(kind)} detail={t(users ? 'userIntro' : 'shopIntro')} />
      <Panel>
        <Filters>
          <div className="grid w-full min-w-0 items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Field
              type="search"
              label={common('search')}
              value={q}
              maxLength={254}
              autoComplete="off"
              placeholder={t(users ? 'userHint' : 'shopHint')}
              onChange={(e) => {
                setQ(e.target.value);
                if (page !== 1) change({});
              }}
            />
            <Label title={t('plan')}>
              <select value={get('plan') ?? ''} onChange={(e) => change({ plan: e.target.value })}>
                <option value="">{t('all')}</option>
                {plans.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.key === 'free' ? t('free') : p.name}
                  </option>
                ))}
              </select>
            </Label>
            {users ? (
              (['from', 'to'] as const).map((k) => (
                <Field
                  key={k}
                  type="date"
                  label={t(k)}
                  value={get(k) ?? ''}
                  onChange={(e) => change({ [k]: e.target.value })}
                />
              ))
            ) : (
              <>
                <Label title={common('status')}>
                  <select value={get('status') ?? ''} onChange={(e) => change({ status: e.target.value })}>
                    <option value="">{t('all')}</option>
                    {(['active', 'suspended', 'deleted'] as const).map((k) => (
                      <option key={k} value={k}>
                        {t(k)}
                      </option>
                    ))}
                  </select>
                </Label>
                <Label title={t('publication')}>
                  <select value={get('published') ?? ''} onChange={(e) => change({ published: e.target.value })}>
                    <option value="">{t('all')}</option>
                    <option value="1">{t('published')}</option>
                    <option value="0">{t('draft')}</option>
                  </select>
                </Label>
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {flags.map((k) => (
              <Button
                key={k}
                aria-pressed={get(k) === '1'}
                tone={get(k) === '1' ? 'primary' : 'plain'}
                onClick={() => change({ [k]: get(k) === '1' ? '' : '1' })}
              >
                {t(k === 'disabled' ? 'locked' : k)}
              </Button>
            ))}
            <Button
              tone="quiet"
              onClick={() => {
                setQ('');
                change(Object.fromEntries([...params.keys()].map((k) => [k, ''])));
              }}
            >
              {t('resetFilters')}
            </Button>
          </div>
        </Filters>
        <Table cols={cols} data={data} error={error} reload={() => reload((n) => n + 1)} empty={common('noMatch')} />
      </Panel>
    </>
  );
}
