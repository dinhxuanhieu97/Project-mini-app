'use client';
import { Credit } from '../money/ShopCredit';
import { Features } from './Features';
import { TabNav } from '../../components/ui/TabNav';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useFormat } from '../../lib/i18n/provider';
import { useData, useSession } from '../../lib/client';
import { ErrorState, EmptyState, Panel, Skeleton } from '../../components/ui/List';
import { Audit } from '../team/Audit';
import { Actions } from './Actions';
import { Back, Fact, Plan, ShopStatus, type Shop, type Role } from './shared';

type Detail = Shop & {
  balance: string | null;
  suspendedAt: string | null;
  suspendedReason: string | null;
  members: { id: string; name: string; email: string; role: Role; joinedAt: string }[];
};

export function ShopDetail() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const { me } = useSession();
  const t = useTranslations();
  const { number, time } = useFormat();
  const [failed, warning] = useState(false);
  const [revision, refresh] = useState(0);
  const { data, error, reload } = useData<Detail>('shops/' + id, revision);
  const last = useRef<Detail>(undefined);
  useEffect(() => { if (data) last.current = data; }, [data]);
  const s = data ?? (last.current?.id === id ? last.current : undefined);
  const audit = me.permissions.includes('audit.read');
  const tabs = ['info', 'members', ...(me.permissions.includes('money.read') ? ['credit' as const] : []), ...(me.permissions.includes('plans.read') ? ['features' as const] : []), ...(audit ? ['audit' as const] : [])] as const;
  const tab = tabs.find((k) => k === params.get('tab')) ?? 'info';
  return (
    <>
      <Back kind="shops" actor={me.id} />
      {failed && (
        <p role="alert" className="rounded-control bg-warning-soft p-4 text-warning">
          {t('customers.mailError')}
        </p>
      )}
      {error && <ErrorState error={error} reload={reload} />}
      {!s ? !error && (
        <Panel>
          <Skeleton />
        </Panel>
      ) : (
        <>
          <Panel>
            <div className="grid gap-5 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-2xl font-bold">{s.name}</h1>
                  <ShopStatus status={s.status} />
                </div>
                <Actions item={s} warning={warning} reload={() => refresh((n) => n + 1)} />
              </div>
              {s.suspendedReason && (
                <p className="rounded-control bg-warning-soft p-3 text-warning">
                  {s.suspendedAt && time(s.suspendedAt)} · {s.suspendedReason}
                </p>
              )}
              <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Fact label={t('customers.owner')}>
                  {s.members.some((m) => m.role === 'OWNER')
                    ? s.members
                        .filter((m) => m.role === 'OWNER')
                        .map((m) => (
                          <Link key={m.id} className="block text-primary hover:underline" href={'/users/' + m.id}>
                            {m.name} · {m.email}
                          </Link>
                        ))
                    : '—'}
                </Fact>
                <Fact label={t('customers.shopPlan')}>
                  <Plan item={s} />
                </Fact>
                <Fact label={t('customers.expiry')}>{s.expiresAt ? time(s.expiresAt) : t('customers.forever')}</Fact>
                {s.balance !== null && me.permissions.includes('money.read') && (
                  <Fact label={t('customers.balance')}>
                    <span className="tabular-nums">
                      {t('customers.creditAmount', { n: number(Number(s.balance)) })}
                    </span>
                  </Fact>
                )}
              </dl>
            </div>
          </Panel>
          <TabNav
            label={t('customers.detail')}
            current={tab}
            tabs={tabs.map((k) => ({
              key: k,
              href: '/shops/' + id + '?tab=' + k,
              label: k === 'credit' ? t('customers.wallet.title') : k === 'features' ? t('customers.features.title') : k === 'audit' ? t('shell.audit') : t(`customers.${k}`),
            }))}
          />
          {tab === 'credit' ? (
            <Credit key={id} id={id} name={s.name} balance={Number(s.balance)} readOnly={s.status === 'deleted'}
              reload={() => refresh((n) => n + 1)} />
          ) : tab === 'features' ? (
            <Features key={id} target="shops" id={id} name={s.name} readOnly={s.status === 'deleted'} />
          ) : tab === 'audit' ? (
            <Audit shopId={id} />
          ) : (
            <Panel>
              {tab === 'info' ? (
                <dl className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3">
                  <Fact label={t('customers.shopId')}>{s.id}</Fact>
                  <Fact label={t('customers.created')}>{time(s.createdAt)}</Fact>
                  <Fact label={t('customers.publication')}>
                    {t(s.published ? 'customers.published' : 'customers.draft')}
                  </Fact>
                </dl>
              ) : !s.members.length ? (
                <EmptyState message={t('customers.emptyMembers')} />
              ) : (
                s.members.map((m) => (
                  <Link
                    key={m.id}
                    href={'/users/' + m.id}
                    className="grid items-center gap-2 border-b border-line p-4 last:border-0 hover:bg-primary-soft sm:grid-cols-3"
                  >
                    <div>
                      <strong className="text-primary">{m.name} →</strong>
                      <p>{m.email}</p>
                    </div>
                    <span>{t(`customers.${m.role}`)}</span>
                    <span className="text-muted">
                      {t('customers.joined')} · {time(m.joinedAt)}
                    </span>
                  </Link>
                ))
              )}
            </Panel>
          )}
        </>
      )}
    </>
  );
}
