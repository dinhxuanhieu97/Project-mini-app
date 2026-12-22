'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type MouseEvent, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../lib/client';
import { tabTitle } from '../../features/alerts/lib/alerts';
import { FLASH_KEY, SHOP_KEY } from '../../lib/session-keys';
import { confirmLeave, discardAll } from '../../lib/dirty';
import { isGalleryPath, opensWithoutShop } from '../../lib/shell-paths';
import { ArrivalBanner, useNewBookings, useNewFeedback, useNewOrders } from '../../features/alerts/components/NewOrders';
import { NotificationBell } from '../../features/alerts/components/NotificationBell';
import { planNotice, type PlanInfo, type UsageSummary } from '../../features/entitlements/lib/usage';
import { ErrorBox, StatusNotice } from '../ui/ui';
import { NavIcon } from '../ui/NavIcon';
import { COMING_SOON } from '../../features/coming-soon/lib/catalog';

export interface ShopInfo {
  id: string;
  name: string;
  role: 'OWNER' | 'ADMIN' | 'STAFF';
  appId: string | null;
}
interface Me {
  user: { id: string; email: string; name: string; isPlatformAdmin?: boolean; emailVerified?: boolean; twoFactorEnabled?: boolean };
  merchants: ShopInfo[];
}

/**
 * `canEdit`: được sửa nội dung (không phải STAFF, gói chưa hết hạn, chủ shop đã bật 2FA). `isManager`: OWNER/ADMIN, kể cả khi bị khóa.
 * `userId`: tài khoản đang đăng nhập.
 */
const ShopContext = createContext<{ shop: ShopInfo; canEdit: boolean; isManager: boolean; userId: string; emailVerified: boolean; renameShop: (name: string) => void } | null>(null);
export function useShop() {
  const v = useContext(ShopContext);
  if (!v) throw new Error('useShop phải nằm trong Shell');
  return v;
}

/** Menu nhóm theo việc. Nhóm đầu không có tiêu đề. */
const NAV_GROUPS: { title?: string; items: { href: string; label: string }[] }[] = [
  { items: [{ href: '/', label: 'Tổng quan' }] },
  {
    title: 'Bán hàng',
    items: [
      { href: '/orders', label: 'Đơn hàng' },
      { href: '/bookings', label: 'Lịch hẹn' },
      { href: '/customers', label: 'Khách hàng' },
      { href: '/feedback', label: 'Phản ánh' },
      { href: '/dossiers', label: 'Hồ sơ' },
      { href: '/payments', label: 'Thanh toán' },
      { href: '/alerts', label: 'Thông báo' },
    ],
  },
  {
    title: 'Nội dung',
    items: [
      { href: '/content/product', label: 'Sản phẩm' },
      { href: '/content/category', label: 'Danh mục' },
      { href: '/content/banner', label: 'Banner' },
      { href: '/content/service', label: 'Dịch vụ' },
      { href: '/content/promotion', label: 'Ưu đãi' },
      { href: '/content/post', label: 'Tin tức' },
      { href: '/content/branch', label: 'Chi nhánh' },
    ],
  },
  {
    title: 'Giao diện',
    items: [
      { href: '/builder', label: 'Giao diện' },
      { href: '/kho-mau', label: 'Kho mẫu' },
      { href: '/addons', label: 'Kho tiện ích' },
    ],
  },
  {
    title: 'Cửa hàng',
    items: [
      { href: '/profile', label: 'Thông tin cửa hàng' },
      { href: '/members', label: 'Thành viên' },
    ],
  },
  {
    title: 'Sắp ra mắt',
    items: COMING_SOON.map((p) => ({ href: `/${p.slug}`, label: p.title })),
  },
  {
    title: 'Tài khoản & gói',
    items: [
      { href: '/usage', label: 'Tài nguyên' },
      { href: '/wallet', label: 'Ví Credit' },
      { href: '/account', label: 'Cài đặt' },
    ],
  },
];
const NAV_COLLAPSED_KEY = 'portal-nav-collapsed';
/** Thanh điều hướng dưới trên điện thoại; các mục còn lại nằm trong ngăn "Thêm". */
const QUICK_NAV = ['/', '/orders', '/bookings', '/builder'];
const ROLE_LABEL: Record<ShopInfo['role'], string> = { OWNER: 'Chủ cửa hàng', ADMIN: 'Quản lý', STAFF: 'Nhân viên' };
/** Từ 1024px trở lên mới có thanh bên cố định (giống Dashboard PNTicket). */
const DESKTOP = '(min-width: 1024px)';

/** Mục menu ứng với đường dẫn: trùng hẳn, hoặc là trang con (vd. /content/product/123). */
function isActive(href: string, path: string) {
  return path === href || (href !== '/' && path.startsWith(href + '/'));
}

/** Ngày giờ ở đầu trang theo giờ Việt Nam. */
function nowText() {
  return new Intl.DateTimeFormat('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date());
}

function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const ICON = {
  chevronLeft: 'M15 6l-6 6 6 6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6 6 18',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  chevronDown: 'M6 9l6 6 6-6',
  chevronUp: 'M6 15l6-6 6 6',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5M12 17h.01',
  doc: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z',
  check: 'M5 12l5 5 9-10',
};

/** Nội dung menu tài khoản, dùng chung cho chân thanh bên và topbar (S135). Gọn theo menu của ChatGPT. */
function AccountMenuBody({ name, email, roleLabel, manager, initial, flyout, onNavigate, onLogout }: { name: string; email: string; roleLabel: string; manager: boolean; initial: string; flyout: 'left' | 'right'; onNavigate: () => void; onLogout: () => void }) {
  const [help, setHelp] = useState(false);
  const item = (href: string, label: string, icon: ReactNode) => (
    <Link href={href} role="menuitem" className="account__item" onClick={onNavigate}>
      {icon}
      {label}
    </Link>
  );
  return (
    <>
      <div className="account__head">
        <span className="avatar avatar--round" aria-hidden="true">
          {initial}
        </span>
        <span>
          <b>{name}</b>
          <small>
            {email} · {roleLabel}
          </small>
        </span>
      </div>
      <div className="account__sep" />
      {manager && item('/wallet', 'Ví Credit', <NavIcon href="/wallet" />)}
      {item('/usage', 'Tài nguyên', <NavIcon href="/usage" />)}
      {manager && item('/profile', 'Thông tin cửa hàng', <NavIcon href="/profile" />)}
      {item('/account', 'Cài đặt', <NavIcon href="/account" />)}
      <div className="account__sep" />
      <div className="account__help" onMouseEnter={() => setHelp(true)} onMouseLeave={() => setHelp(false)}>
        <button type="button" role="menuitem" className="account__item" aria-haspopup="menu" aria-expanded={help} onClick={() => {
            // Chuột: rê vào đã mở, bấm chỉ giữ mở. Cảm ứng và màn hẹp (không rê được): bấm để bật/tắt.
            const hover = window.matchMedia('(hover: hover) and (min-width: 641px)').matches;
            setHelp((h) => (hover ? true : !h));
          }}
        >
          <Icon d={ICON.help} size={20} />
          Trợ giúp
          <span className="account__chev" aria-hidden="true">
            <Icon d={help ? ICON.chevronUp : ICON.chevronDown} size={16} />
          </span>
        </button>
        {help && (
          <div className={`account__fly account__fly--${flyout}`}>
            <div className="account__flypanel" role="group" aria-label="Trợ giúp">
              {item('/dieu-khoan', 'Điều khoản dịch vụ', <Icon d={ICON.doc} size={20} />)}
              {item('/chinh-sach-du-lieu', 'Chính sách dữ liệu', <Icon d={ICON.shield} size={20} />)}
            </div>
          </div>
        )}
      </div>
      <button type="button" role="menuitem" className="account__item account__item--danger" onClick={onLogout}>
        <Icon d={ICON.logout} size={20} />
        Đăng xuất
      </button>
    </>
  );
}

/** Chỉ hiện với quản trị viên nền tảng, trong nhóm "Quản trị". */
const PLATFORM_NAV = [
  { href: '/platform/topups', label: 'Nạp tiền' },
  { href: '/platform/invoices', label: 'Hóa đơn' },
];

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [me, setMe] = useState<Me>();
  const [shopId, setShopId] = useState<string>();
  const [error, setError] = useState<unknown>();
  // Thu gọn sidebar, nhớ lựa chọn giữa các lần mở.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    setCollapsed(localStorage.getItem(NAV_COLLAPSED_KEY) === '1');
  }, []);
  function toggleCollapsed() {
    setTip(null);
    setCollapsed((c) => {
      localStorage.setItem(NAV_COLLAPSED_KEY, c ? '0' : '1');
      return !c;
    });
  }
  // Phím "[" thu gọn/mở rộng thanh bên trên máy tính, trừ khi đang gõ.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      if (!window.matchMedia(DESKTOP).matches) return;
      e.preventDefault();
      toggleCollapsed();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Nhãn nổi khi thanh bên thu gọn. Render qua portal vì menu có thanh cuộn (cắt mất nhãn)
  // và `backdrop-filter` của thanh bên làm `position: fixed` bên trong bị lệch.
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null);
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;
  function showTip(e: SyntheticEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-label]');
    const label = el?.dataset.label;
    const always = el?.classList.contains('side__collapse');
    if (!el || !label || (!always && !collapsedRef.current) || !window.matchMedia(DESKTOP).matches) return setTip(null);
    const r = el.getBoundingClientRect();
    setTip({ label, top: r.top + r.height / 2, left: r.right + 12 });
  }
  const hideTip = () => setTip(null);
  useEffect(() => {
    if (!tip) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setTip(null);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', hideTip, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', hideTip, true);
    };
  }, [tip]);

  // Ngăn menu trượt (điện thoại) và menu tài khoản trên topbar.
  const [drawer, setDrawer] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const drawerTrigger = useRef<HTMLButtonElement>(null);
  function openDrawer(e: MouseEvent<HTMLButtonElement>) {
    drawerTrigger.current = e.currentTarget;
    setDrawer(true);
  }
  useEffect(() => {
    if (!drawer || !drawerRef.current) return;
    const panel = drawerRef.current;
    const siblings = Array.from(panel.parentElement?.children ?? []).filter((node): node is HTMLElement => node instanceof HTMLElement && node !== panel);
    const previous = siblings.map(node => node.inert);
    siblings.forEach(node => { node.inert = true; });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const controls = Array.from(panel.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]')).filter(node => node.checkVisibility());
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    panel.addEventListener('keydown', trap);
    return () => {
      panel.removeEventListener('keydown', trap);
      siblings.forEach((node, index) => { node.inert = previous[index] ?? false; });
      document.body.style.overflow = overflow;
      if (drawerTrigger.current?.checkVisibility()) drawerTrigger.current.focus();
    };
  }, [drawer]);
  const [account, setAccount] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  // Menu tài khoản ở chân thanh bên (S132).
  const [sideMenu, setSideMenu] = useState(false);
  // Menu chọn cửa hàng: tự dựng, không dùng <select> gốc (S130).
  const [shopMenu, setShopMenu] = useState(false);
  const shopRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setDrawer(false);
    setAccount(false);
    setShopMenu(false);
    setSideMenu(false);
  }, [path]);
  useEffect(() => {
    if (!drawer && !account && !shopMenu && !sideMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (account) accountRef.current?.querySelector<HTMLButtonElement>('.account__btn')?.focus();
      if (shopMenu) shopRef.current?.querySelector<HTMLButtonElement>('.shop-pick__btn')?.focus();
      setDrawer(false);
      setAccount(false);
      setShopMenu(false);
      if (sideMenu) document.querySelector<HTMLButtonElement>('.side-account__btn')?.focus();
      setSideMenu(false);
    };
    const onDown = (e: PointerEvent) => {
      if (account && !accountRef.current?.contains(e.target as Node)) setAccount(false);
      if (shopMenu && !shopRef.current?.contains(e.target as Node)) setShopMenu(false);
      if (sideMenu && !(e.target as Element).closest?.('.side-account')) setSideMenu(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [drawer, account, shopMenu, sideMenu]);
  useEffect(() => {
    const desktop = window.matchMedia(DESKTOP);
    const close = () => desktop.matches && setDrawer(false);
    desktop.addEventListener('change', close);
    return () => desktop.removeEventListener('change', close);
  }, []);

  // Chỉ tính ở trình duyệt để không lệch khi hydrate.
  const [now, setNow] = useState('');
  useEffect(() => {
    const tick = () => setNow(nowText());
    tick();
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, []);

  const [flash, setFlash] = useState<string>();
  useEffect(() => {
    const text = sessionStorage.getItem(FLASH_KEY);
    if (!text) return;
    sessionStorage.removeItem(FLASH_KEY);
    setFlash(text);
  }, []);
  // Shell nằm ở layout chung nên không dựng lại khi chuyển trang: dải báo chỉ hiện ở trang đầu tiên.
  const firstPath = useRef(path);
  useEffect(() => {
    if (path !== firstPath.current) setFlash(undefined);
  }, [path]);

  useEffect(() => {
    api<Me>('/api/proxy/auth/me')
      .then((m) => {
        setMe(m);
        const saved = localStorage.getItem(SHOP_KEY);
        setShopId(m.merchants.find((s) => s.id === saved)?.id ?? m.merchants[0]?.id);
      })
      .catch(setError);
  }, []);

  const [plan, setPlan] = useState<PlanInfo>();
  useEffect(() => {
    setPlan(undefined);
    if (!shopId) return;
    api<UsageSummary>('/api/proxy/manage/entitlements/summary', { merchantId: shopId })
      .then((s) => setPlan(s.plan))
      .catch(() => undefined);
  }, [shopId]);
  const notice = plan ? planNotice(plan, new Date()) : null;

  const orders = useNewOrders(shopId);
  const bookings = useNewBookings(shopId);
  const feedback = useNewFeedback(shopId);
  // Quản trị viên nền tảng: số hóa đơn chờ xuất, tải lại khi chuyển trang (vừa ghi số xong thì giảm).
  const [invoices, setInvoices] = useState<{ pending: number; overdue: number }>();
  const isPlatformAdmin = !!me?.user.isPlatformAdmin;
  useEffect(() => {
    if (!isPlatformAdmin) return;
    api<{ pending: number; overdue: number }>('/api/proxy/platform/invoices/summary').then(setInvoices).catch(() => undefined);
  }, [isPlatformAdmin, path]);
  const waiting: Record<string, { count: number; label: string } | undefined> = {
    '/orders': { count: orders.count, label: `${orders.count} đơn chờ xác nhận` },
    '/bookings': { count: bookings.count, label: `${bookings.count} lịch hẹn chờ xác nhận` },
    '/feedback': { count: feedback.count, label: `${feedback.count} phản ánh mới` },
    '/platform/invoices': invoices && {
      count: invoices.pending,
      label: `${invoices.pending} hóa đơn chờ xuất${invoices.overdue ? `, ${invoices.overdue} quá 1 ngày` : ''}`,
    },
  };
  useEffect(() => {
    document.title = tabTitle(orders.count + bookings.count + feedback.count);
  }, [orders.count, bookings.count, feedback.count, path]);

  async function logout() {
    if (!confirmLeave()) return;
    discardAll();
    await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    window.location.replace('/login');
  }

  /** Mọi liên kết trong Portal (menu, thông báo, các bước bắt đầu) đều hỏi trước khi bỏ phần đang gõ. */
  function guardLinks(e: MouseEvent) {
    const a = (e.target as Element).closest('a[href]');
    if (!a || a.getAttribute('target') === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const href = a.getAttribute('href')!;
    // Next.js không chuyển trang khi sự kiện đã bị chặn.
    if (href.startsWith('/') && href !== path && !confirmLeave()) e.preventDefault();
  }

  if (!me)
    return (
      <div className="center">
        {error ? (
          <div className="stack center-stack">
            <ErrorBox error={error} />
            {/* Không có khung menu khi chưa tải được tài khoản: cho thử lại tại chỗ. */}
            <button type="button" className="btn btn--ghost" onClick={() => window.location.reload()}>
              Thử lại
            </button>
          </div>
        ) : (
          'Đang tải…'
        )}
      </div>
    );
  const shop = me.merchants.find((s) => s.id === shopId);

  const allNav = [...NAV_GROUPS, ...(me.user.isPlatformAdmin ? [{ title: 'Quản trị', items: PLATFORM_NAV }] : [])];
  const flatNav = allNav.flatMap((g) => g.items.map((n) => ({ ...n, group: g.title })));
  const current = flatNav.find((n) => n.href === path) ?? flatNav.find((n) => isActive(n.href, path));
  const shopName = shop?.name ?? 'Mini App Portal';
  const userName = me.user.name?.trim() || me.user.email;
  const roleLabel = shop ? ROLE_LABEL[shop.role] : me.user.isPlatformAdmin ? 'Quản trị nền tảng' : 'Chưa có cửa hàng';
  const initial = (s: string) => s.trim().charAt(0).toUpperCase() || 'M';
  const quick = QUICK_NAV.map((href) => flatNav.find((n) => n.href === href)!).filter(Boolean);
  const moreCount = Object.entries(waiting).reduce((sum, [href, w]) => sum + (QUICK_NAV.includes(href) ? 0 : w?.count ?? 0), 0);

  /** Nội dung thanh bên, dùng chung cho thanh cố định (máy tính) và ngăn trượt (điện thoại). */
  const navigation = (
    <>
      <Link href="/" className="side__brand" title={shopName} data-label={shopName}>
        <span className="side__mark" aria-hidden="true">
          {initial(shopName)}
        </span>
        <span className="side__text">
          <strong>{shopName}</strong>
          <small>Mini App Portal</small>
        </span>
      </Link>
      <nav aria-label="Điều hướng quản trị">
        {allNav.map((g) => (
          <div key={g.title ?? 'main'} className="side__group">
            {g.title && <p className="side__group-title">{g.title}</p>}
            {g.items.map((n) => {
              const w = waiting[n.href];
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  data-label={n.label}
                  aria-label={w?.count ? `${n.label}, ${w.label}` : n.label}
                  aria-current={isActive(n.href, path) && current?.href === n.href ? 'page' : undefined}
                >
                  <NavIcon href={n.href} />
                  <span className="side__label">{n.label}</span>
                  {!!w?.count && (
                    <span className="nav-count" aria-hidden="true">
                      {w.count}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="side__account side-account">
        {sideMenu && (
          <div className="account__menu side-account__menu" role="menu" aria-label="Tài khoản">
            <AccountMenuBody name={userName} email={me.user.email} roleLabel={roleLabel} manager={shop?.role !== 'STAFF'} initial={initial(userName)} flyout="right" onNavigate={() => setSideMenu(false)} onLogout={logout} />
          </div>
        )}
        <button
          type="button"
          className="side-account__btn"
          aria-haspopup="menu"
          aria-expanded={sideMenu}
          aria-label={`Tài khoản ${userName}`}
          data-label={sideMenu ? undefined : `${userName} · ${roleLabel}`}
          onClick={() => setSideMenu((o) => !o)}
        >
          <span className="avatar" aria-hidden="true">
            {initial(userName)}
          </span>
          <span className="side__text side-account__who">
            <b title={userName}>{userName}</b>
            <small>{roleLabel}</small>
          </span>
          <span className="side__text side-account__chev">
            <Icon d={ICON.chevronUp} size={16} />
          </span>
        </button>
      </div>
    </>
  );

  return (
    <div className={`shell${collapsed ? ' shell--collapsed' : ''}`} onClickCapture={guardLinks}>
      <a href="#main" className="skip-link">
        Đến nội dung chính
      </a>
      <aside className="side side--rail" aria-label="Menu" onMouseOver={showTip} onFocus={showTip} onMouseLeave={hideTip} onBlur={hideTip}>
        <button
          type="button"
          className="side__collapse"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          aria-keyshortcuts="["
          aria-label={collapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
          data-label={collapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
        >
          {/* Một mũi tên, xoay 180° theo trạng thái (CSS dựa vào aria-expanded). */}
          <Icon d={ICON.chevronLeft} size={15} />
        </button>
        {navigation}
      </aside>
      {tip &&
        createPortal(
          <div role="tooltip" className="nav-tip" style={{ top: tip.top, left: tip.left }}>
            {tip.label}
          </div>,
          document.body,
        )}
      {drawer && (
        <div ref={drawerRef} className="drawer" role="dialog" aria-modal="true" aria-label="Điều hướng">
          <div className="drawer__backdrop" onClick={() => setDrawer(false)} />
          <aside className="side side--drawer">
            <button type="button" className="shell-btn drawer__close" aria-label="Đóng menu" onClick={() => setDrawer(false)} autoFocus>
              <Icon d={ICON.close} />
            </button>
            {navigation}
          </aside>
        </div>
      )}
      <header className="topbar">
        <button type="button" className="shell-btn topbar__menu" aria-label="Mở menu" aria-expanded={drawer} aria-haspopup="dialog" onClick={openDrawer}>
          <Icon d={ICON.menu} />
        </button>
        <div className="topbar__title">
          <p className="topbar__crumb">
            {current?.group && <span>{current.group} › </span>}
            {current?.label ?? 'Quản trị'}
          </p>
          <p className="topbar__date">{now || '\u00a0'}</p>
        </div>
        <div className="topbar__shop shop-pick" ref={shopRef}>
          {me.merchants.length <= 1 ? (
            <span className="shop-pick__static" title={shopName}>
              {shopName}
            </span>
          ) : (
            <>
              <button
                type="button"
                className="shop-pick__btn"
                aria-label={`Cửa hàng: ${shopName}. Đổi cửa hàng`}
                aria-haspopup="listbox"
                aria-expanded={shopMenu}
                onClick={() => setShopMenu((o) => !o)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown' && !shopMenu) {
                    e.preventDefault();
                    setShopMenu(true);
                  }
                }}
              >
                <span className="shop-pick__name">{shopName}</span>
                <Icon d={ICON.chevronDown} size={16} />
              </button>
              {shopMenu && (
                <ul
                  className="shop-pick__menu"
                  role="listbox"
                  aria-label="Chọn cửa hàng"
                  ref={(el) => el?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()}
                  onKeyDown={(e) => {
                    const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="option"]')];
                    const i = items.indexOf(document.activeElement as HTMLElement);
                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                      e.preventDefault();
                      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
                    } else if (e.key === 'Tab') setShopMenu(false);
                  }}
                >
                  {me.merchants.map((s) => {
                    const dup = me.merchants.filter((o) => o.name === s.name).length > 1;
                    const selected = s.id === shopId;
                    const pick = () => {
                      setShopMenu(false);
                      shopRef.current?.querySelector<HTMLButtonElement>('.shop-pick__btn')?.focus();
                      if (selected || !confirmLeave()) return;
                      localStorage.setItem(SHOP_KEY, s.id);
                      setShopId(s.id);
                    };
                    return (
                      <li
                        key={s.id}
                        role="option"
                        tabIndex={-1}
                        aria-selected={selected}
                        className="shop-pick__item"
                        onClick={pick}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            pick();
                          }
                        }}
                      >
                        <span className="avatar" aria-hidden="true">
                          {initial(s.name)}
                        </span>
                        <span className="shop-pick__text">
                          <b>{s.name}</b>
                          <small>
                            {ROLE_LABEL[s.role]}
                            {dup && ` · mã ${s.id.slice(-4)}`}
                          </small>
                        </span>
                        {selected && <Icon d={ICON.check} size={16} />}
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
        {shop && <NotificationBell key={`${me.user.id}:${shop.id}`} merchantId={shop.id} userId={me.user.id} plan={notice} invoices={invoices} />}
        <div className="account" ref={accountRef}>
          <button type="button" className="account__btn" aria-label="Tài khoản" aria-haspopup="menu" aria-expanded={account} onClick={() => setAccount((a) => !a)}>
            <span className="avatar avatar--round">{initial(userName)}</span>
          </button>
          {account && (
            <div className="account__menu" role="menu">
              <AccountMenuBody name={userName} email={me.user.email} roleLabel={roleLabel} manager={shop?.role !== 'STAFF'} initial={initial(userName)} flyout="left" onNavigate={() => setAccount(false)} onLogout={logout} />
            </div>
          )}
        </div>
      </header>
      <main id="main" tabIndex={-1} className="main">
        {flash && (
          <div className="flash">
            <StatusNotice>{flash} <Link href="/">Xem các bước bắt đầu</Link></StatusNotice>
          </div>
        )}
        {me.user.emailVerified === false && <VerifyEmailBanner email={me.user.email} />}
        {[orders, bookings, feedback].map((f) => f.arrived && <ArrivalBanner key={f.arrived.tag} arrival={f.arrived} onClose={f.dismiss} />)}
        {path.startsWith('/platform/') ? (
          // Trang quản trị nền tảng không gắn với cửa hàng nào.
          me.user.isPlatformAdmin ? children : <div className="alert">Chỉ quản trị viên nền tảng xem được trang này.</div>
        ) : shop ? (
          // key theo shop: đổi cửa hàng thì dựng lại toàn bộ trang, không lẫn dữ liệu.
          <ShopContext.Provider
            key={shop.id}
            value={{ shop, canEdit: shop.role !== 'STAFF' && !plan?.locked, isManager: shop.role !== 'STAFF', userId: me.user.id, emailVerified: me.user.emailVerified !== false, renameShop: (name) => setMe({ ...me, merchants: me.merchants.map((m) => (m.id === shop.id ? { ...m, name } : m)) }) }}
          >
            {notice && (
              <div className={`alert ${notice.tone === 'error' ? 'alert--error' : ''}`} role="status">
                {notice.text} {path !== '/usage' && <Link href="/usage">Xem tài nguyên</Link>}
              </div>
            )}
            {shop.role === 'STAFF' && <div className="alert">Vai trò STAFF xử lý được đơn hàng; các phần khác chỉ xem.</div>}
            {children}
          </ShopContext.Provider>
        ) : (
          <div className={isGalleryPath(path) ? 'stack stack--wide' : 'stack'}>
            <div className="alert">
              Tài khoản chưa thuộc cửa hàng nào. <Link href="/kho-mau">Tạo cửa hàng từ Kho mẫu</Link>, hoặc nhờ chủ cửa hàng gửi lời mời vào email của bạn.
              {path !== '/account' && (
                <>
                  {' '}
                  Vừa xóa nhầm? <Link href="/account">Khôi phục cửa hàng</Link>.
                </>
              )}
            </div>
            {/* Cài đặt (để khôi phục) và Kho mẫu (để tạo cửa hàng mới) không gắn với cửa hàng: vẫn mở được. */}
            {opensWithoutShop(path) && children}
          </div>
        )}
        <footer className="shell__foot">{shopName} · Giờ Việt Nam (UTC+7)</footer>
      </main>
      {!drawer && (
        <nav className="bottom-nav" aria-label="Điều hướng nhanh">
          {quick.map((n) => (
            <Link key={n.href} href={n.href} aria-current={isActive(n.href, path) && current?.href === n.href ? 'page' : undefined}>
              <NavIcon href={n.href} />
              <span>{n.label}</span>
              {!!waiting[n.href]?.count && <b className="nav-dot" aria-label={waiting[n.href]!.label} />}
            </Link>
          ))}
          <button type="button" aria-haspopup="dialog" onClick={openDrawer} aria-label={moreCount ? `Thêm, ${moreCount} việc chờ` : 'Thêm'}>
            <Icon d={ICON.more} size={20} />
            <span>Thêm</span>
            {moreCount > 0 && <b className="nav-dot" aria-hidden="true" />}
          </button>
        </nav>
      )}
    </div>
  );
}

/** Email chưa xác minh (T2): nhắc mở thư, cho gửi lại. */
function VerifyEmailBanner({ email }: { email: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState<unknown>();

  async function resend() {
    setState('busy');
    setError(undefined);
    try {
      const r = await api<{ verified: boolean }>('/api/proxy/auth/email/resend', { method: 'POST' });
      if (r.verified) return window.location.reload();
      setState('sent');
    } catch (e) {
      setError(e);
      setState('idle');
    }
  }

  return (
    <div className="alert alert--warn verify-banner" role="status">
      {state === 'sent' ? (
        <span>Đã gửi lại thư xác minh tới {email}. Kiểm tra hộp thư, cả mục thư rác.</span>
      ) : (
        <>
          <span>Email {email} chưa được xác minh. Mở thư chúng tôi đã gửi và bấm liên kết xác minh.</span>
          <button type="button" className="btn btn--ghost" onClick={resend} disabled={state === 'busy'}>
            {state === 'busy' ? 'Đang gửi…' : 'Gửi lại thư xác minh'}
          </button>
        </>
      )}
      {error ? <ErrorBox error={error} /> : null}
    </div>
  );
}
