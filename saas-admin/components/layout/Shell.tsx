'use client';
import { useTranslations, useLocale } from 'use-intl';
import { useFormat } from '../../lib/i18n/provider';
import { LocalePicker } from '../ui/LocaleSwitch';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect, type ReactNode } from 'react';
import { Session, api, useData } from '../../lib/client';
import { type Me, menuFor } from '../../lib/rules';
import { Login } from '../../features/auth/Login';
import { Button, Dialog, Toast } from '../ui/Controls';
import { ErrorState, Skeleton, EmptyState } from '../ui/List';
import { Icon, Brand } from '../ui/Icon';

function Clock() {
  const t = useTranslations();
  const { time } = useFormat();
  const [date, set] = useState('');
  useEffect(() => {
    const tick = () => set(time(new Date().toISOString()));
    tick();
    const timer = setInterval(tick, 10000);
    return () => clearInterval(timer);
  }, [time]);
  return (
    <span className="hidden items-center gap-2 tabular-nums text-muted sm:flex">
      <Icon name="history" />
      {date} · {t('shell.country')}
    </span>
  );
}
function Counts({ version, href }: { version: number; href: string }) {
  const t = useTranslations();
  const topups = href === '/payments/review';
  const { data, error } = useData<unknown[] | { pending: number; overdue: number }>(
    topups ? 'topups?status=open' : 'invoices/summary',
    version,
  );
  if (error) return <span title={t('shell.noCounts')}>—</span>;
  if (!data) return null;
  const n = Array.isArray(data) ? data.length : data.pending,
    overdue = !Array.isArray(data) && data.overdue;
  return (
    <span
      title={overdue ? t('shell.late', { n: overdue }) : undefined}
      className={
        'ml-auto rounded-full px-2 py-0.5 text-xs font-bold ' +
        (overdue ? 'bg-warning-soft text-warning' : 'bg-canvas text-muted')
      }
    >
      {n}
      {topups && n === 100 ? '+' : ''}
    </span>
  );
}
export function Shell({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const path = usePathname();
  const [me, set] = useState<Me>(),
    [error, fail] = useState<Error>(),
    [expired, expire] = useState(false);
  const [compact, collapse] = useState(false),
    [open, drawer] = useState(false),
    [message, notify] = useState(''),
    [version, bump] = useState(0);
  const locale = useLocale();
  useEffect(() => {
    notify('');
  }, [locale]);
  function load() {
    fail(undefined);
    api<Me>('me')
      .then((profile) => {
        if (path === '/') {
          location.replace(menuFor(profile.permissions)[0]!.href);
          return;
        }
        set(profile);
      })
      .catch((err) => {
        if (err.code === 'EXPIRED') location.replace('/login');
        else fail(err);
      });
  }
  useEffect(() => {
    if (!me) load();
    else fail(undefined);
  }, [locale]);
  useEffect(() => {
    if (!me) return;
    const end = () => expire(true);
    window.addEventListener('expired', end);
    return () => window.removeEventListener('expired', end);
  }, [me]);
  useEffect(() => {
    drawer(false);
    bump((n) => n + 1);
  }, [path]);
  if (error && !me) return <ErrorState error={error} reload={load} />;
  if (!me) return <Skeleton />;
  const nav = menuFor(me.permissions),
    here = nav.find((n) => n.href === path);
  function side(small: boolean) {
    return (
      <div className="flex min-h-full flex-col gap-8">
        <Brand compact={small} />
        <nav className="grid gap-6" aria-label={t('shell.nav')}>
          {[...new Set(nav.map((n) => n.group))].map((group) => (
            <div key={group} className="grid gap-1">
              {!small && <h2 className="mb-1 px-3 text-xs font-semibold tracking-wider text-muted uppercase">{t(group)}</h2>}
              {nav
                .filter((n) => n.group === group)
                .map((n) => (
                  <Link
                    key={n.href}
                    href={n.href}
                    prefetch={false}
                    title={t(n.label)}
                    aria-label={t(n.label)}
                    onClick={() => drawer(false)}
                    aria-current={n === here ? 'page' : undefined}
                    className={
                      'flex min-h-12 items-center gap-3 rounded-control px-3 font-medium ' +
                      (n === here ? 'bg-primary-soft text-primary' : 'hover:bg-canvas')
                    }
                  >
                    <Icon name={n.icon} />
                    {!small && (
                      <>
                        {t(n.label)}
                        {group === 'shell.money' && <Counts version={version} href={n.href} />}
                      </>
                    )}
                  </Link>
                ))}
            </div>
          ))}
        </nav>
        <div className="mt-auto border-t border-line pt-4">
          {!small && (
            <div className="mb-3 px-2">
              <strong>{me!.name || me!.email}</strong>
              <div className="mt-1 text-xs text-muted">{me!.email}</div>
            </div>
          )}
          <Button
            tone="quiet"
            aria-label={t('common.logout')}
            title={t('common.logout')}
            onClick={async () => {
              try {
                await api('auth/logout', {});
                location.replace('/login');
              } catch (e) {
                drawer(false);
                fail(e as Error);
              }
            }}
          >
            <Icon name="logout" />
            {!small && t('common.logout')}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <Session.Provider
      value={{
        me,
        done: (text) => {
          notify(text);
          bump((n) => n + 1);
        },
      }}
    >
      <aside
        className={
          'fixed inset-y-4 left-4 hidden overflow-auto rounded-panel border border-line bg-surface px-4 py-5 shadow-sm lg:block ' +
          (compact ? 'w-rail' : 'w-side')
        }
      >
        {side(compact)}
      </aside>
      {open && (
        <Dialog drawer title={t('shell.menu')} close={() => drawer(false)}>
          {side(false)}
        </Dialog>
      )}
      <div className={compact ? 'lg:ml-28' : 'lg:ml-72'}>
        <header className="flex min-h-20 flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            <Button
              tone="plain"
              aria-label={compact ? t('shell.expand') : t('shell.collapse')}
              className="max-lg:hidden"
              onClick={() => collapse(!compact)}
            >
              <Icon name="menu" />
            </Button>
            <Button tone="plain" className="lg:hidden" aria-label={t('shell.open')} onClick={() => drawer(true)}>
              <Icon name="menu" />
            </Button>
            <span className="hidden text-muted sm:inline">{t(here?.group ?? 'shell.admin')} /</span>
            <strong className="hidden sm:inline">{t(here?.label ?? 'shell.access')}</strong>
            <div className="sm:hidden">
              <Brand />
            </div>
          </div>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
            <Clock />
            <span className="flex items-center gap-2 font-semibold text-primary">
              <Icon name="shield" />
              {t(`common.${me.role}`)}
            </span>
            <LocalePicker />
          </div>
        </header>
        <main className="mx-auto grid max-w-screen-2xl min-w-0 gap-5 px-3 pt-3 pb-12 sm:px-6">
          {error && <ErrorState error={error} reload={() => fail(undefined)} />}
          {here ? children : <EmptyState message={t('shell.restricted')} />}
        </main>
      </div>
      {message && <Toast message={message} close={() => notify('')} />}
      {expired && (
        <Dialog title={t('shell.expired')}>
          <p className="mb-4">{t('shell.resume')}</p>
          <Login
            email={me.email}
            success={async () => {
              const fresh = await api<Me>('me');
              if (fresh.id !== me.id || fresh.role !== me.role) {
                location.replace('/');
                return;
              }
              set(fresh);
              expire(false);
            }}
          />
          <Button tone="quiet" className="mt-3" onClick={() => location.replace('/login')}>
            {t('shell.discard')}
          </Button>
        </Dialog>
      )}
    </Session.Provider>
  );
}
