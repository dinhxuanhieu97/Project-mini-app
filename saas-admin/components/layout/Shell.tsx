'use client';
import { useTranslations, useLocale } from 'use-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import { Session, api, useData } from '../../lib/client';
import { type Me, menuFor } from '../../lib/rules';
import { Login } from '../../features/auth/Login';
import { Button, Dialog, Toast } from '../ui/Controls';
import { ErrorState, Skeleton, EmptyState } from '../ui/List';
import { Icon, Brand } from '../ui/Icon';
import { LocalePicker } from '../ui/LocaleSwitch';
import { AccountRow } from './AccountMenu';
import { Foot, Topbar } from './Topbar';

function Counts({ version, href }: { version: number; href: string }) {
  const t = useTranslations();
  const topups = href === '/payments/review';
  const { data, error } = useData<unknown[] | { pending: number; overdue: number } | { counts: { new: number } }>(
    href === '/miniapps' ? 'miniapps?countsOnly=1' : topups ? 'topups?status=open' : 'invoices/summary',
    version,
  );
  if (error) return <span title={t('shell.noCounts')}>—</span>;
  if (!data) return null;
  const n = Array.isArray(data) ? data.length : 'counts' in data ? data.counts.new : data.pending,
    overdue = 'overdue' in data && data.overdue;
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
      .then(set)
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
  const carried = useRef(false);
  useEffect(() => {
    drawer(false);
    bump((n) => n + 1);
    // Câu báo nói về trang vừa rời: sang trang khác thì bỏ (S558).
    if (carried.current) carried.current = false;
    else notify('');
  }, [path]);
  if (error && !me) return <ErrorState error={error} reload={load} />;
  if (!me) return <Skeleton />;
  const nav = menuFor(me.permissions),
    here = nav.find((n) => n.href === path || (n.group === 'customers.group' && path.startsWith(n.href + '/'))),
    // Trang của chính mình: ai trong đội cũng vào được, mở từ menu tài khoản nên không có trong menu trái.
    own = path === '/account';
  async function logout() {
    try {
      await api('auth/logout', {});
      location.replace('/login');
    } catch (e) {
      drawer(false);
      fail(e as Error);
    }
  }
  function side(small: boolean) {
    return (
      <>
        <div className="-mx-1.5 flex min-h-0 grow flex-col gap-8 overflow-y-auto px-1.5 pb-2">
          <Brand compact={small} />
          <nav className="grid gap-6" aria-label={t('shell.nav')}>
            {[...new Set(nav.map((n) => n.group))].map((group) => (
              <div key={group} className="grid gap-1">
                {!small && group !== 'shell.admin' && <h2 className="mb-1 px-3 text-xs font-semibold tracking-wider text-muted uppercase">{t(group)}</h2>}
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
                          {(n.href === '/payments/review' || n.href === '/invoices' || n.href === '/miniapps') && <Counts version={version} href={n.href} />}
                        </>
                      )}
                    </Link>
                  ))}
              </div>
            ))}
          </nav>
        </div>
        <div className="shrink-0 border-t border-line pt-3">
          <AccountRow me={me!} compact={small} leave={() => drawer(false)} logout={logout} />
        </div>
      </>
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
        carry: () => {
          carried.current = true;
        },
        update: (fields) => set((old) => old && { ...old, ...fields }),
      }}
    >
      <aside
        className={
          'fixed inset-y-4 left-4 z-30 hidden rounded-panel border border-line bg-surface lg:block ' + (compact ? 'w-rail' : 'w-side')
        }
      >
        <div className="flex h-full flex-col px-4 pt-5 pb-3">{side(compact)}</div>
        <button
          type="button"
          aria-label={compact ? t('shell.expand') : t('shell.collapse')}
          aria-expanded={!compact}
          className="absolute top-3 -right-5.5 grid size-11 place-items-center rounded-full border border-line bg-surface text-muted shadow-md hover:bg-primary hover:text-surface"
          onClick={() => collapse(!compact)}
        >
          <span className={compact ? 'rotate-180' : ''}>
            <Icon name="back" />
          </span>
        </button>
      </aside>
      {open && (
        <Dialog drawer title={t('shell.menu')} close={() => drawer(false)}>
          {side(false)}
        </Dialog>
      )}
      <div className={'flex min-h-dvh flex-col gap-5 px-3 pb-3 lg:pr-4 lg:pb-4 ' + (compact ? 'lg:pl-33' : 'lg:pl-77')}>
        <Topbar
          me={me}
          group={own ? undefined : (here?.group ?? 'shell.admin')}
          label={own ? 'shell.profile' : (here?.label ?? 'shell.access')}
          open={open}
          menu={() => drawer(true)}
          logout={logout}
        />
        <main className="grid min-w-0 gap-5">
          {error && <ErrorState error={error} reload={() => fail(undefined)} />}
          {here || own ? children : <EmptyState message={t('shell.restricted')} />}
        </main>
        <Foot role={me.role} />
      </div>
      {message && <Toast key={version} message={message} close={() => notify('')} />}
      {expired && (
        <Dialog title={t('shell.expired')}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p>{t('shell.resume')}</p>
            <LocalePicker />
          </div>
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
