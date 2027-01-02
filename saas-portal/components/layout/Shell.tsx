'use client';
import { FEATURES, type FeatureFlags, type FeatureLockReasons } from '@saas/schema';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type MouseEvent, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { useLocale, useTranslations } from 'use-intl';
import { api, FEATURES_CHANGED, MERCHANT_SUSPENDED } from '../../lib/client';
import { SuspendedShop } from './SuspendedShop';
import type { T } from '../../lib/i18n/messages';
import { useFormat, useOpenLocales } from '../../lib/i18n/provider';
import { tabTitle } from '../../features/alerts/lib/alerts';
import { FLASH_KEY, SHOP_KEY } from '../../lib/session-keys';
import { announceSignedIn } from '../../lib/announce-signed-in';
import { confirmLeave, discardAll } from '../../lib/dirty';
import { isGalleryPath, opensWithoutShop } from '../../lib/shell-paths';
import { scrollToShow } from '../../lib/scrollToShow';
import { ArrivalBanner, useNewBookings, useNewFeedback, useNewOrders, usePaymentChecks } from '../../features/alerts/components/NewOrders';
import { NotificationBell } from '../../features/alerts/components/NotificationBell';
import { useNotices } from '../../features/alerts/components/useNotices';
import { menuCount } from '../../features/alerts/lib/notifications';
import { CountBadge } from '../ui/CountBadge';
import { planNotice, type UsageSummary } from '../../features/entitlements/lib/usage';
import { ErrorBox, StatusNotice } from '../ui/ui';
import { Loading } from '../ui/Loading';
import { LocaleMenuItems, LocalePicker } from '../ui/LocalePicker';
import { LocaleFlag } from '../ui/LocaleFlag';
import { NavIcon } from '../ui/NavIcon';
import { LockedButton, LockNotice } from '../../features/entitlements/components/FeatureLock';
import { featurePage, featureReason, menuLock, type FeaturePage } from '../../features/entitlements/lib/locks';
import { COMING_SOON } from '../../features/coming-soon/lib/catalog';

export interface ShopInfo {
  id: string;
  name: string;
  role: 'OWNER' | 'ADMIN' | 'STAFF';
  appId: string | null;
  suspended?: { at: string | null; reason?: string };
}
interface Me {
  user: { id: string; email: string; name: string; emailVerified?: boolean; twoFactorEnabled?: boolean };
  merchants: ShopInfo[];
}

/**
 * `canEdit`: được sửa nội dung (không phải STAFF, gói chưa hết hạn, cửa hàng đang hoạt động). `isManager`: OWNER/ADMIN, kể cả khi bị khóa.
 * `userId`, `userEmail`: tài khoản đang đăng nhập.
 */
const ShopContext = createContext<{ features: FeatureFlags; lockReasons: FeatureLockReasons; shop: ShopInfo; canEdit: boolean; isManager: boolean; userId: string; userEmail: string; emailVerified: boolean; renameShop: (name: string) => void } | null>(null);
export function useShop() {
  const v = useContext(ShopContext);
  if (!v) throw new Error('useShop phải nằm trong Shell');
  return v;
}

/** Khi mở bằng địa chỉ cũ, vẫn xem được dữ liệu và biết vì sao không thể tạo mới. */
export function FeatureOff({ name }: { name: FeaturePage }) {
  const { features, lockReasons } = useShop();
  const t = useTranslations('common.featureOff');
  return features[name] ? null : <LockNotice key={lockReasons[name]} reason={featureReason(name, lockReasons[name])} featureKey={name}>{t(name)}</LockNotice>;
}

/** Trang vừa có trong khung quản trị vừa có bản công khai (Kho mẫu) hỏi trước khi dùng `useShop`. */
export const useInShell = () => useContext(ShopContext) !== null;

type ShellKey = Parameters<T<'shell'>>[0];

/** Menu nhóm theo việc; `title`, `label` là khóa trong `messages/<ngôn ngữ>/shell.json`. Nhóm đầu không có tiêu đề. */
interface NavGroup {
  title?: ShellKey;
  /** `hidden`: không hiện trong menu (đã có lối vào khác, ví dụ ngăn tài khoản) nhưng vẫn dùng cho tên trang ở đầu trang. */
  items: { href: string; label: ShellKey; hidden?: boolean }[];
}
const NAV_GROUPS: NavGroup[] = [
  { items: [{ href: '/', label: 'nav.overview' }] },
  {
    title: 'group.sales',
    items: [
      { href: '/orders', label: 'nav.orders' },
      { href: '/bookings', label: 'nav.bookings' },
      { href: '/customers', label: 'nav.customers' },
      { href: '/vouchers', label: 'nav.vouchers' },
      { href: '/feedback', label: 'nav.feedback' },
      { href: '/dossiers', label: 'nav.dossiers' },
      { href: '/payments', label: 'nav.payments' },
      { href: '/alerts', label: 'nav.alerts' },
    ],
  },
  {
    title: 'group.content',
    items: [
      { href: '/content/product', label: 'nav.product' },
      { href: '/content/category', label: 'nav.category' },
      { href: '/content/banner', label: 'nav.banner' },
      { href: '/content/service', label: 'nav.service' },
      { href: '/content/promotion', label: 'nav.promotion' },
      { href: '/content/post', label: 'nav.post' },
      { href: '/content/branch', label: 'nav.branch' },
    ],
  },
  {
    title: 'group.design',
    items: [
      { href: '/builder', label: 'nav.builder' },
      { href: '/kho-mau', label: 'nav.templates' },
      { href: '/addons', label: 'nav.addons' },
    ],
  },
  {
    title: 'group.shop',
    items: [
      { href: '/profile', label: 'nav.profile' },
      { href: '/members', label: 'nav.members' },
    ],
  },
  {
    title: 'group.soon',
    items: COMING_SOON.map((p) => ({ href: `/${p.slug}`, label: `soon.${p.slug}` as ShellKey })),
  },
  {
    title: 'group.account',
    items: [
      { href: '/usage', label: 'nav.usage' },
      { href: '/wallet', label: 'nav.wallet' },
      { href: '/account', label: 'nav.account', hidden: true },
    ],
  },
];
const NAV_COLLAPSED_KEY = 'portal-nav-collapsed';
/** Các nhóm menu đang thu gọn trên trình duyệt này (mảng khóa `title`). */
const NAV_CLOSED_KEY = 'portal-nav-closed';
function readClosed(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(NAV_CLOSED_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
/** Thanh điều hướng dưới trên điện thoại; các mục còn lại nằm trong ngăn "Thêm". */
const QUICK_NAV = ['/', '/orders', '/bookings', '/builder'];
/** Từ 1024px trở lên mới có thanh bên cố định (giống Dashboard PNTicket). */
const DESKTOP = '(min-width: 1024px)';

/** Mục menu ứng với đường dẫn: trùng hẳn, hoặc là trang con (vd. /content/product/123). */
function isActive(href: string, path: string) {
  return path === href || (href !== '/' && path.startsWith(href + '/'));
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

/** Mục có menu phụ trong menu tài khoản (Ngôn ngữ, Trợ giúp). */
function AccountFlyout({ label, icon, side, children }: { label: string; icon: ReactNode; side: 'left' | 'right'; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  // Chuột: rê vào là mở, bấm chỉ giữ mở. Cảm ứng và màn hẹp: chỉ bấm mới bật/tắt; chạm cũng sinh sự kiện rê vào,
  // nghe cả hai thì chạm lần đầu vừa mở vừa đóng.
  const hover = () => window.matchMedia('(hover: hover) and (min-width: 641px)').matches;
  return (
    <div className="account__help" onMouseEnter={() => hover() && setOpen(true)} onMouseLeave={() => hover() && setOpen(false)}>
      <button
        type="button"
        role="menuitem"
        className="account__item"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => hover() || !o)}
      >
        {typeof icon === 'string' ? <Icon d={icon} size={20} /> : icon}
        {label}
        <span className="account__chev" aria-hidden="true">
          <Icon d={open ? ICON.chevronUp : ICON.chevronDown} size={16} />
        </span>
      </button>
      {open && (
        <div className={`account__fly account__fly--${side}`}>
          <div className="account__flypanel" role="group" aria-label={label}>
            {children}
          </div>
        </div>
      )}
    </div>
  );
}

/** Nội dung menu tài khoản, dùng chung cho chân thanh bên và topbar (S135). Gọn theo menu của ChatGPT. */
function AccountMenuBody({ name, email, roleLabel, manager, initial, flyout, onNavigate, onLogout }: { name: string; email: string; roleLabel: string; manager: boolean; initial: string; flyout: 'left' | 'right'; onNavigate: () => void; onLogout: () => void }) {
  const t = useTranslations('shell');
  const legal = useTranslations('common.legal');
  const common = useTranslations('common');
  const manyLocales = useOpenLocales().length > 1;
  const locale = useLocale();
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
      {manager && item('/wallet', t('nav.wallet'), <NavIcon href="/wallet" />)}
      {item('/usage', t('nav.usage'), <NavIcon href="/usage" />)}
      {manager && item('/profile', t('nav.profile'), <NavIcon href="/profile" />)}
      {item('/account', t('nav.account'), <NavIcon href="/account" />)}
      <div className="account__sep" />
      {manyLocales && (
        <AccountFlyout label={common('language')} icon={<LocaleFlag locale={locale} />} side={flyout}>
          <LocaleMenuItems signedIn />
        </AccountFlyout>
      )}
      <AccountFlyout label={t('help')} icon={ICON.help} side={flyout}>
        {item('/dieu-khoan', legal('terms'), <Icon d={ICON.doc} size={20} />)}
        {item('/chinh-sach-du-lieu', legal('privacy'), <Icon d={ICON.shield} size={20} />)}
      </AccountFlyout>
      <button type="button" role="menuitem" className="account__item account__item--danger" onClick={onLogout}>
        <Icon d={ICON.logout} size={20} />
        {t('signOut')}
      </button>
    </>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const t = useTranslations('shell');
  const common = useTranslations('common');
  const format = useFormat();
  const alerts = useTranslations('alerts');
  const entitlements = useTranslations('entitlements');
  const [me, setMe] = useState<Me>();
  const [shopId, setShopId] = useState<string>();
  const [error, setError] = useState<unknown>();
  // Thu gọn sidebar, nhớ lựa chọn giữa các lần mở.
  const [collapsed, setCollapsed] = useState(false);
  // Chỉ trượt khi người dùng bấm thu gọn; tải trang hay đổi khổ màn hình thì vào chỗ ngay (S408).
  const [sliding, setSliding] = useState(false);
  useEffect(() => {
    setCollapsed(localStorage.getItem(NAV_COLLAPSED_KEY) === '1');
  }, []);
  function toggleCollapsed() {
    setTip(null);
    setSliding(true);
    setCollapsed((c) => {
      localStorage.setItem(NAV_COLLAPSED_KEY, c ? '0' : '1');
      return !c;
    });
  }
  // Thu gọn từng nhóm menu. Mở trang nằm trong nhóm đang gọn thì nhóm đó tự mở để thấy mình đang ở đâu.
  const [closed, setClosed] = useState<string[]>([]);
  useEffect(() => {
    const here = NAV_GROUPS.find((g) => g.items.some((n) => isActive(n.href, path)))?.title;
    const saved = readClosed();
    const next = saved.filter((k) => k !== here);
    if (next.length !== saved.length) localStorage.setItem(NAV_CLOSED_KEY, JSON.stringify(next));
    setClosed(next);
  }, [path]);
  function toggleGroup(key: string) {
    const next = closed.includes(key) ? closed.filter((k) => k !== key) : [...closed, key];
    localStorage.setItem(NAV_CLOSED_KEY, JSON.stringify(next));
    setClosed(next);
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
      if (e.key !== 'Escape' || (e.target instanceof Element && e.target.closest('dialog[open]'))) return;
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

  // Menu trái cuộn riêng: tải trang, đổi trang, thu gọn/mở rộng hay mở ngăn menu thì đưa mục đang mở vào tầm nhìn (S417, S419).
  const signedIn = !!me;
  useLayoutEffect(() => {
    const reveal = () =>
      document.querySelectorAll<HTMLElement>('.side nav [aria-current="page"]').forEach((item) => {
        const nav = item.closest('nav')!;
        if (!nav.clientHeight) return;
        const { top, bottom } = nav.getBoundingClientRect();
        nav.scrollTop = scrollToShow({ top, bottom, scrollTop: nav.scrollTop }, item.getBoundingClientRect());
      });
    reveal();
    // Nhóm đang gọn vừa tự mở (S400) thì chờ mở xong rồi mới đo được chỗ đúng.
    const timer = setTimeout(reveal, 260);
    return () => clearTimeout(timer);
  }, [path, drawer, signedIn, collapsed]);

  // Chỉ tính ở trình duyệt để không lệch khi hydrate.
  const [now, setNow] = useState('');
  useEffect(() => {
    const tick = () => setNow(format.now(new Date()));
    tick();
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, [format]);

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
        // Mọi đường đăng nhập (mật khẩu, 2FA, đăng ký, lời mời, Google, Facebook) đều kết thúc ở khung này.
        announceSignedIn();
        const saved = localStorage.getItem(SHOP_KEY);
        setShopId(m.merchants.find((s) => s.id === saved)?.id ?? m.merchants[0]?.id);
      })
      .catch(setError);
  }, []);

  const shop = me?.merchants.find((s) => s.id === shopId);
  const suspended = !!shop?.suspended;
  const activeShopId = suspended ? undefined : shop?.id;
  // Nhiều yêu cầu có thể cùng báo tạm ngưng. Giữ nguyên trang và lựa chọn trong lúc kiểm tra.
  const refreshing = useRef(false);
  const refreshMe = useCallback(async () => {
    if (refreshing.current) return false;
    refreshing.current = true;
    setError(undefined);
    try {
      const next = await api<Me>('/api/proxy/auth/me');
      setMe(next);
      setShopId((id) => next.merchants.some((m) => m.id === id) ? id : next.merchants[0]?.id);
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally {
      refreshing.current = false;
    }
  }, []);
  useEffect(() => {
    const event = suspended ? 'focus' : MERCHANT_SUSPENDED;
    window.addEventListener(event, refreshMe);
    return () => window.removeEventListener(event, refreshMe);
  }, [suspended, refreshMe]);

  const [usage, setUsage] = useState<{ id: string } & Pick<UsageSummary, 'plan' | 'features' | 'pending' | 'lockReasons'>>();
  const [usageFallbackId, setUsageFallbackId] = useState<string>();
  useEffect(() => {
    if (!activeShopId) { setUsage(undefined); return; }
    let active = true;
    // Chỉ chờ lần đầu của cửa hàng này. Nếu mạng treo, vẫn mở trang và nhận kết quả đến muộn.
    setUsageFallbackId(undefined);
    const fallback = () => { if (active) setUsageFallbackId(activeShopId); };
    const timer = setTimeout(fallback, 5_000);
    let latest = 0;
    const load = () => {
      const request = ++latest;
      api<UsageSummary>('/api/proxy/manage/entitlements/summary', { merchantId: activeShopId })
        .then(({ plan, features, pending, lockReasons }) => {
          if (active && request === latest) setUsage({ id: activeShopId, plan, features, pending, lockReasons });
        })
        .catch(() => { if (request === latest) fallback(); })
        .finally(() => { if (request === latest) clearTimeout(timer); });
    };
    load();
    window.addEventListener('focus', load);
    window.addEventListener(FEATURES_CHANGED, load);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener('focus', load);
      window.removeEventListener(FEATURES_CHANGED, load);
    };
  }, [activeShopId]);
  const own = usage?.id === activeShopId ? usage : undefined;
  const checkingPlan = !!activeShopId && !own && usageFallbackId !== activeShopId;
  const plan = own?.plan;
  const notice = plan ? planNotice(plan, new Date(), alerts, entitlements, format) : null;

  const orders = useNewOrders(activeShopId);
  const bookings = useNewBookings(activeShopId);
  const feedback = useNewFeedback(activeShopId);
  const payments = usePaymentChecks(activeShopId);
  // Chuông và menu cùng đọc một nguồn: `notices`. Mở một trang thì thông báo của trang đó thành đã đọc ở cả hai nơi.
  const notices = useNotices(activeShopId, me?.user.id, notice);
  const pending: Record<string, { count: number; label: string } | undefined> = {
    '/orders': { count: orders.count, label: t('waiting.orders', { n: orders.count }) },
    '/bookings': { count: bookings.count, label: t('waiting.bookings', { n: bookings.count }) },
    '/feedback': { count: feedback.count, label: t('waiting.feedback', { n: feedback.count }) },
    '/payments': { count: payments.count, label: t('waiting.payments', { n: payments.count }) },
  };
  const waiting: Record<string, { count: number; label: string } | undefined> = {};
  for (const href of new Set([...Object.keys(pending), ...Object.keys(notices.unreadByHref)])) {
    const unread = notices.unreadByHref[href] ?? 0;
    const shown = menuCount(pending[href]?.count ?? 0, unread);
    if (shown.count > 0) waiting[href] = { count: shown.count, label: shown.kind === 'unread' ? t('waiting.unread', { n: unread }) : pending[href]!.label };
  }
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
            <ErrorBox error={error} keep />
            {/* Không có khung menu khi chưa tải được tài khoản: cho thử lại tại chỗ. */}
            <button type="button" className="btn btn--ghost" onClick={() => window.location.reload()}>
              {common('retry')}
            </button>
          </div>
        ) : (
          common('loading')
        )}
      </div>
    );

  const allNav = NAV_GROUPS.map((g) => ({
    key: g.title,
    title: g.title && t(g.title),
    items: g.items.map((n) => ({ ...n, label: t(n.label), lock: menuLock(n.href, own), checking: checkingPlan && !!featurePage(n.href) })),
  }));
  const flatNav = allNav.flatMap((g) => g.items.map((n) => ({ ...n, group: g.title })));
  const current = flatNav.find((n) => n.href === path) ?? flatNav.find((n) => isActive(n.href, path));
  const shopName = shop?.name ?? 'Mini App Portal';
  const userName = me.user.name?.trim() || me.user.email;
  const roleLabel = t(shop ? `role.${shop.role}` : 'role.none');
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
      <nav aria-label={t('menuNav')}>
        {allNav.map((g) => {
          const open = !g.key || !closed.includes(g.key);
          const count = g.items.reduce((sum, n) => sum + (waiting[n.href]?.count ?? 0), 0);
          // Trang chưa làm xong: chỉ còn tiêu đề khóa, không xổ ra; bấm thì báo “Sắp ra mắt” (S589).
          if (g.key === 'group.soon') return (
            <div key={g.key} className="side__group">
              <LockedButton label={g.title!} reason="soon" className="side__group-title"><span>{g.title}</span></LockedButton>
            </div>
          );
          return (
            <div key={g.key ?? 'main'} className={`side__group${open ? '' : ' side__group--closed'}`}>
              {g.key && (
                <button
                  type="button"
                  className="side__group-title"
                  aria-expanded={open}
                  aria-label={!open && count ? t('groupWaiting', { group: g.title!, n: count }) : undefined}
                  onClick={() => toggleGroup(g.key!)}
                >
                  <span>{g.title}</span>
                  {!open && <CountBadge count={count} className="nav-count" />}
                  <Icon d={ICON.chevronUp} size={16} />
                </button>
              )}
              <div className="side__items">
                <div>
                  {g.items.filter((n) => !n.hidden).map((n) => {
                    const w = waiting[n.href];
                    const active = isActive(n.href, path) && current?.href === n.href;
                    const content = <><NavIcon href={n.href} /><span className="side__label">{n.label}</span></>;
                    if (n.lock) return (
                      <LockedButton key={n.href} label={n.label} reason={n.lock} featureKey={featurePage(n.href)} current={active} className="side__locked">
                        {content}
                      </LockedButton>
                    );
                    return (
                      <Link
                        key={n.href}
                        href={n.href}
                        inert={n.checking}
                        data-label={n.label}
                        aria-label={w?.count ? `${n.label}${format.comma}${w.label}` : n.label}
                        aria-current={active ? 'page' : undefined}
                      >
                        {content}
                        <CountBadge count={w?.count ?? 0} className="nav-count" />
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </nav>
      <div className="side__account side-account">
        {sideMenu && (
          <div className="account__menu side-account__menu" role="menu" aria-label={t('account')}>
            <AccountMenuBody name={userName} email={me.user.email} roleLabel={roleLabel} manager={shop?.role !== 'STAFF'} initial={initial(userName)} flyout="right" onNavigate={() => setSideMenu(false)} onLogout={logout} />
          </div>
        )}
        <button
          type="button"
          className="side-account__btn"
          aria-haspopup="menu"
          aria-expanded={sideMenu}
          aria-label={t('accountOf', { name: userName })}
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
    <div
      className={`shell${collapsed ? ' shell--collapsed' : ''}${sliding ? ' shell--sliding' : ''}`}
      onClickCapture={guardLinks}
      onTransitionEnd={(e) => e.target === e.currentTarget && setSliding(false)}
    >
      <a href="#main" className="skip-link">
        {t('skip')}
      </a>
      <aside className="side side--rail" aria-label={t('menu')} onMouseOver={showTip} onFocus={showTip} onMouseLeave={hideTip} onBlur={hideTip}>
        <button
          type="button"
          className="side__collapse"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          aria-keyshortcuts="["
          aria-label={t(collapsed ? 'menuExpand' : 'menuCollapse')}
          data-label={t(collapsed ? 'menuExpand' : 'menuCollapse')}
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
        <div ref={drawerRef} className="drawer" role="dialog" aria-modal="true" aria-label={t('menuDrawer')}>
          <div className="drawer__backdrop" onClick={() => setDrawer(false)} />
          <aside className="side side--drawer">
            <button type="button" className="shell-btn drawer__close" aria-label={t('menuClose')} onClick={() => setDrawer(false)} autoFocus>
              <Icon d={ICON.close} />
            </button>
            {navigation}
          </aside>
        </div>
      )}
      <header className="topbar">
        <button type="button" className="shell-btn topbar__menu" aria-label={t('menuOpen')} aria-expanded={drawer} aria-haspopup="dialog" onClick={openDrawer}>
          <Icon d={ICON.menu} />
        </button>
        <div className="topbar__title">
          <p className="topbar__crumb">
            {current?.group && <span>{current.group} › </span>}
            {current?.label ?? t('fallbackTitle')}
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
                aria-label={t('shopSwitch', { name: shopName })}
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
                  aria-label={t('shopChoose')}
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
                            {t(`role.${s.role}`)}
                            {dup && ` · ${t('shopCode', { code: s.id.slice(-4) })}`}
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
        <LocalePicker signedIn />
        {shop && !suspended && <NotificationBell key={`${me.user.id}:${shop.id}`} notices={notices} />}
        <div className="account" ref={accountRef}>
          <button type="button" className="account__btn" aria-label={t('account')} aria-haspopup="menu" aria-expanded={account} onClick={() => setAccount((a) => !a)}>
            <span className="avatar avatar--round">{initial(userName)}</span>
          </button>
          {account && (
            <div className="account__menu" role="menu">
              <AccountMenuBody name={userName} email={me.user.email} roleLabel={roleLabel} manager={shop?.role !== 'STAFF'} initial={initial(userName)} flyout="left" onNavigate={() => setAccount(false)} onLogout={logout} />
            </div>
          )}
        </div>
      </header>
      <main id="main" tabIndex={-1} className={checkingPlan ? 'main main--checking-plan' : 'main'} aria-busy={checkingPlan}>
        {/* Trang vẫn dựng và tải song song, chỉ hiện cùng lúc với dải báo để tránh đẩy nội dung. */}
        {checkingPlan && <div className="main__loading"><Loading shape="page" count={3} size="l" /></div>}
        {flash && (
          <div className="flash">
            <StatusNotice>{flash} <Link href="/">{t('firstSteps')}</Link></StatusNotice>
          </div>
        )}
        {me.user.emailVerified === false && <VerifyEmailBanner email={me.user.email} />}
        {[orders, bookings, feedback].map((f) => f.arrived && <ArrivalBanner key={f.arrived.tag} arrival={f.arrived} onClose={f.dismiss} />)}
        {shop ? (
          // key theo shop: đổi cửa hàng thì dựng lại toàn bộ trang, không lẫn dữ liệu.
          <ShopContext.Provider
            key={shop.id}
            value={{ features: own?.features ?? FEATURES, lockReasons: own?.lockReasons ?? {}, shop, canEdit: !suspended && shop.role !== 'STAFF' && !plan?.locked, isManager: shop.role !== 'STAFF', userId: me.user.id, userEmail: me.user.email, emailVerified: me.user.emailVerified !== false, renameShop: (name) => setMe({ ...me, merchants: me.merchants.map((m) => (m.id === shop.id ? { ...m, name } : m)) }) }}
          >
            {notice && (
              <div className={`alert flash ${notice.tone === 'error' ? 'alert--error' : ''}`} role="status">
                {notice.text} {path !== '/addons' && <Link href="/addons">{t('seePlan')}</Link>}
              </div>
            )}
            {shop.suspended ? (
              <SuspendedShop owner={shop.role === 'OWNER'} reason={shop.suspended.reason} reload={refreshMe} />
            ) : shop.role === 'STAFF' && <div className="alert">{t('staffNote')}</div>}
            {suspended && error ? <ErrorBox error={error} /> : null}
            {(!suspended || opensWithoutShop(path)) && children}
          </ShopContext.Provider>
        ) : (
          <div className={isGalleryPath(path) ? 'stack stack--wide' : 'stack'}>
            <div className="alert">
              {t.rich('noShop', { create: (text) => <Link href="/kho-mau">{text}</Link> })}
              {path !== '/account' && (
                <>
                  {' '}
                  {t.rich('noShopRestore', { restore: (text) => <Link href="/account">{text}</Link> })}
                </>
              )}
            </div>
            {/* Cài đặt (để khôi phục) và Kho mẫu (để tạo cửa hàng mới) không gắn với cửa hàng: vẫn mở được. */}
            {opensWithoutShop(path) && children}
          </div>
        )}
        <footer className="shell__foot">{t('foot', { shop: shopName })}</footer>
      </main>
      {!drawer && (
        <nav className="bottom-nav" aria-label={t('menuQuick')}>
          {quick.map((n) => {
            const active = isActive(n.href, path) && current?.href === n.href;
            const content = <><NavIcon href={n.href} /><span>{n.label}</span></>;
            return n.lock ? (
              <LockedButton key={n.href} label={n.label} reason={n.lock} featureKey={featurePage(n.href)} current={active} className="bottom-nav__locked">
                {content}
              </LockedButton>
            ) : (
              <Link key={n.href} href={n.href} inert={n.checking} aria-current={active ? 'page' : undefined}>
                {content}
                {!!waiting[n.href]?.count && <b className="nav-dot" aria-label={waiting[n.href]!.label} />}
              </Link>
            );
          })}
          <button type="button" aria-haspopup="dialog" onClick={openDrawer} aria-label={moreCount ? t('moreWaiting', { n: moreCount }) : t('more')}>
            <Icon d={ICON.more} size={20} />
            <span>{t('more')}</span>
            {moreCount > 0 && <b className="nav-dot" aria-hidden="true" />}
          </button>
        </nav>
      )}
    </div>
  );
}

/** Email chưa xác minh (T2): nhắc mở thư, cho gửi lại. */
function VerifyEmailBanner({ email }: { email: string }) {
  const t = useTranslations('shell.verify');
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
        <span>{t('sent', { email })}</span>
      ) : (
        <>
          <span>{t('pending', { email })}</span>
          <button type="button" className="btn btn--ghost" onClick={resend} disabled={state === 'busy'}>
            {t(state === 'busy' ? 'sending' : 'resend')}
          </button>
        </>
      )}
      {error ? <ErrorBox error={error} /> : null}
    </div>
  );
}
