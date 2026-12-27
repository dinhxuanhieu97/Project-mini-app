'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect, type ReactNode } from 'react';
import { Session, api, useData } from '../../lib/client';
import { type Me, menuFor, roles, time } from '../../lib/rules';
import { Login } from '../../features/auth/Login';
import { Button, Dialog, Toast } from '../ui/Controls';
import { ErrorState, Skeleton, EmptyState } from '../ui/List';
import { Icon, Brand } from '../ui/Icon';

function Clock() {
  const [date, set] = useState('');
  useEffect(() => {
    const tick = () => set(time(new Date().toISOString()));
    tick();
    const timer = setInterval(tick, 10000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="hidden items-center gap-2 tabular-nums text-muted sm:flex">
      <Icon name="history" />
      {date} · Việt Nam
    </span>
  );
}
function Counts({ version, href }: { version: number; href: string }) {
  const topups = href === '/payments/review';
  const { data, error } = useData<unknown[] | { pending: number; overdue: number }>(
    topups ? 'topups?status=open' : 'invoices/summary',
    version,
  );
  if (error) return <span title="Chưa tải được số lượng">—</span>;
  if (!data) return null;
  const n = Array.isArray(data) ? data.length : data.pending,
    overdue = !Array.isArray(data) && data.overdue;
  return (
    <span
      title={overdue ? overdue + ' hóa đơn quá 1 ngày' : undefined}
      className={
        'ml-auto rounded-full px-2 py-0.5 text-xs font-bold ' + (overdue ? 'bg-warning-soft text-warning' : 'bg-canvas text-muted')
      }
    >
      {n}
      {topups && n === 100 ? '+' : ''}
    </span>
  );
}
export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [me, set] = useState<Me>(),
    [error, fail] = useState<Error>(),
    [expired, expire] = useState(false);
  const [compact, collapse] = useState(false),
    [open, drawer] = useState(false),
    [message, notify] = useState(''),
    [version, bump] = useState(0);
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
  useEffect(load, []);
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
        <nav className="grid gap-6" aria-label="Điều hướng chính">
          {[...new Set(nav.map((n) => n.group))].map((group) => (
            <div key={group} className="grid gap-1">
              {!small && <h2 className="mb-1 px-3 text-xs font-semibold tracking-wider text-muted uppercase">{group}</h2>}
              {nav
                .filter((n) => n.group === group)
                .map((n) => (
                  <Link
                    key={n.href}
                    href={n.href}
                    prefetch={false}
                    title={n.label}
                    aria-label={n.label}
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
                        {n.label}
                        {group === 'Tiền' && <Counts version={version} href={n.href} />}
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
            aria-label="Đăng xuất"
            title="Đăng xuất"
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
            {!small && 'Đăng xuất'}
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
        <Dialog drawer title="Menu" close={() => drawer(false)}>
          {side(false)}
        </Dialog>
      )}
      <div className={compact ? 'lg:ml-28' : 'lg:ml-72'}>
        <header className="flex min-h-20 flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            <Button
              tone="plain"
              aria-label={compact ? 'Mở rộng menu' : 'Thu gọn menu'}
              className="max-lg:hidden"
              onClick={() => collapse(!compact)}
            >
              <Icon name="menu" />
            </Button>
            <Button tone="plain" className="lg:hidden" aria-label="Mở menu" onClick={() => drawer(true)}>
              <Icon name="menu" />
            </Button>
            <span className="hidden text-muted sm:inline">{here?.group || 'Quản trị'} /</span>
            <strong className="hidden sm:inline">{here?.label || 'Phân quyền'}</strong>
            <div className="sm:hidden">
              <Brand />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Clock />
            <span className="flex items-center gap-2 font-semibold text-primary">
              <Icon name="shield" />
              {roles[me.role]}
            </span>
          </div>
        </header>
        <main className="mx-auto grid max-w-screen-2xl min-w-0 gap-5 px-3 pt-3 pb-12 sm:px-6">
          {error && <ErrorState error={error} reload={() => fail(undefined)} />}
          {here ? children : <EmptyState message="Bạn cần vai trò Quản trị cao nhất để xem trang này." />}
        </main>
      </div>
      {message && <Toast message={message} close={() => notify('')} />}
      {expired && (
        <Dialog title="Phiên đã hết">
          <p className="mb-4">Đăng nhập lại để tiếp tục. Nội dung đang nhập vẫn được giữ.</p>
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
            Bỏ bản nháp và thoát
          </Button>
        </Dialog>
      )}
    </Session.Provider>
  );
}
