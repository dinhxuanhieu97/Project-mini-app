'use client';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { useData } from '../../lib/client';
import { useFormat } from '../../lib/i18n/provider';
import { ErrorState, Panel, Skeleton } from '../../components/ui/List';
import { Icon } from '../../components/ui/Icon';

type Summary = Record<
  'unmatched' | 'oldestDays' | 'pending' | 'overdue' | 'expiring' | 'newUsers' | 'published' | 'monthVnd' | 'credits',
  number | null
>;

export function Overview() {
  const t = useTranslations('customers');
  const { number, vnd } = useFormat();
  const { data: d, error, reload } = useData<Summary>('overview');
  if (error) return <ErrorState error={error} reload={reload} />;
  if (!d)
    return (
      <Panel>
        <Skeleton />
      </Panel>
    );
  const tasks = [
    {
      value: d.unmatched,
      label: t('unmatched'),
      hint: d.oldestDays ? t('oldest', { n: d.oldestDays }) : t('oldestToday'),
      href: '/payments/review?status=open',
    },
    { value: d.pending, label: t('pending'), hint: d.overdue ? t('late', { n: d.overdue }) : t('onTime'), href: '/invoices?status=pending' },
    { value: d.expiring, label: t('expiring'), hint: t('week'), href: '/shops?expiring=1' },
  ].filter((x) => x.value);
  const stats = [
    { label: t('newUsers'), value: d.newUsers, hint: t('recent'), icon: 'people' },
    { label: t('live'), value: d.published, hint: t('liveHint'), icon: 'store' },
    { label: t('money'), value: d.monthVnd, hint: t('month'), icon: 'invoice' },
    { label: t('credit'), value: d.credits, hint: t('allWallets'), icon: 'wallet' },
  ] as const;
  return (
    <>
      <h1 className="text-2xl font-bold">{t('overview')}</h1>
      <Panel>
        <h2 className="px-5 py-4 text-lg font-bold">{t('work')}</h2>
        {!tasks.length && (
          <p className="flex items-center gap-3 px-5 pb-5 text-success">
            <Icon name="check" />
            {t('clear')}
          </p>
        )}
        {tasks.map((x) => (
          <Link
            key={x.href}
            href={x.href}
            className="grid grid-cols-[auto_1fr_auto] items-center gap-3 border-t border-line p-4 hover:bg-primary-soft sm:grid-cols-[auto_1fr_1fr_auto] sm:px-5"
          >
            <span className="row-span-2 min-w-11 rounded-control bg-warning-soft p-2 text-center text-lg font-bold tabular-nums text-warning sm:row-span-1">
              {number(x.value!)}
            </span>
            <strong>{x.label}</strong>
            <span className="col-start-2 text-sm text-muted sm:col-start-3">{x.hint}</span>
            <span className="col-start-3 row-span-2 row-start-1 font-semibold text-primary sm:col-start-4 sm:row-span-1">
              {x.href.startsWith('/shops') ? t('view') : t('review')} →
            </span>
          </Link>
        ))}
      </Panel>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2 2xl:grid-cols-4">
        {stats.map(
          (x) =>
            x.value !== null && (
              <Panel key={x.icon}>
                <div className="grid gap-3 p-5">
                  <h2 className="flex items-center gap-2 font-semibold">
                    <span className="text-primary">
                      <Icon name={x.icon} />
                    </span>
                    {x.label}
                  </h2>
                  <strong className="text-2xl font-bold tabular-nums">
                    {x.icon === 'invoice' ? vnd(x.value) : number(x.value)}
                  </strong>
                  <p className="text-sm text-muted">{x.hint}</p>
                </div>
              </Panel>
            ),
        )}
      </div>
    </>
  );
}
