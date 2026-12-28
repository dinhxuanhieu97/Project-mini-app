'use client';
import { Features } from './Features';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useData, useSession } from '../../lib/client';
import { useFormat } from '../../lib/i18n/provider';
import { ErrorState, EmptyState, Panel, Skeleton, StatusBadge } from '../../components/ui/List';
import { Back, Fact, LastSeen, Plan, ShopStatus, UserStatus } from './shared';
import { Actions, type Profile } from './Actions';
import { History, Notes } from './Records';

export function UserDetail() {
  const { id } = useParams<{ id: string }>();
  const { me } = useSession();
  const { time } = useFormat();
  const t = useTranslations('customers');
  const [failed, warning] = useState(false);
  const [version, bump] = useState(0);
  const { data, error, reload: load } = useData<Profile>('users/' + id);
  // Đang tải lại thì giữ hồ sơ cũ trên màn hình, để ghi chú đang gõ dở không bị mất.
  const last = useRef<Profile>(undefined);
  useEffect(() => {
    if (data) last.current = data;
  }, [data]);
  const u = data ?? (last.current?.id === id ? last.current : undefined);
  const reload = () => {
    bump((n) => n + 1);
    load();
  };
  return (
    <>
      <Back kind="users" actor={me.id} />
      {failed && (
        <p role="alert" className="rounded-control bg-warning-soft p-4 text-warning">
          {t('mailError')}
        </p>
      )}
      {error && <ErrorState error={error} reload={reload} />}
      {!u ? (
        !error && (
          <Panel>
            <Skeleton />
          </Panel>
        )
      ) : (
        <>
          <Panel>
            <div className="grid gap-5 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-bold">{u.name}</h1>
                <UserStatus user={u} />
                {u.staff && <StatusBadge>{t('team')}</StatusBadge>}
              </div>
              {u.disabledAt && (
                <p className="rounded-control bg-warning-soft p-3 text-warning">
                  {time(u.disabledAt)} · {u.disabledReason}
                </p>
              )}
              {u.pendingEmail && (
                <div className="grid gap-3 rounded-control bg-warning-soft p-3">
                  <p className="font-medium break-all text-warning">{t('waiting', { email: u.pendingEmail })}</p>
                  <Actions item={u} reload={reload} warning={warning} pending />
                </div>
              )}
              <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <Fact label={t('email')}>
                  {u.email}
                  <div className="mt-1">
                    <StatusBadge tone={u.verified ? 'success' : 'warning'}>
                      {t(u.verified ? 'verified' : 'unverified')}
                    </StatusBadge>
                  </div>
                </Fact>
                <Fact label={t('methods')}>
                  {[...(u.hasPassword ? [t('password')] : []), ...u.providers.map((p) => t(p))].join(' · ') || '—'}
                </Fact>
                <Fact label={t('twoFactor')}>{t(u.twoFactorEnabled ? 'on' : 'off')}</Fact>
                <Fact label={t('lastSeen')}>
                  <LastSeen at={u.lastSeenAt} />
                  <p className="text-sm font-normal text-muted">{t('lastSeenHint')}</p>
                </Fact>
                <Fact label={t('registered')}>{time(u.createdAt)}</Fact>
                <Fact label={t('accountPlan')}>
                  <Plan item={u} />
                </Fact>
              </dl>
            </div>
          </Panel>
          <div className="grid min-w-0 gap-5 xl:grid-cols-2">
            <Panel>
              <h2 className="p-5 text-lg font-bold">
                {t('shops')} · {u.shops.filter((s) => s.status !== 'deleted').length}
              </h2>
              {!u.shops.length ? (
                <EmptyState message={t('emptyShops')} />
              ) : (
                u.shops.map((s) => (
                  <Link
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3 hover:bg-primary-soft"
                    href={'/shops/' + s.id}
                  >
                    <div>
                      <strong className="text-primary">{s.name} →</strong>
                      <p className="text-muted">{t(s.role)}</p>
                    </div>
                    <ShopStatus status={s.status} />
                  </Link>
                ))
              )}
            </Panel>
            <Panel>
              <div className="p-5">
                <Actions item={u} reload={reload} warning={warning} />
              </div>
            </Panel>
            <Notes key={'n' + u.id} user={u.id} />
            {/* Tải lại sau mỗi thao tác: hồ sơ mới thì lịch sử cũng mới. */}
            <History key={'h' + u.id} user={u.id} version={version} />
          </div>
          {me.permissions.includes('plans.read') && <Features key={id} target="users" id={id} name={u.email} changed={() => bump((n) => n + 1)} />}
        </>
      )}
    </>
  );
}
