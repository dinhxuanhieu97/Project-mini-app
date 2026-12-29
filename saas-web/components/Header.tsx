'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { Dictionary } from '../content/i18n';
import { fill } from '../content/i18n/fill';
import { homePath, LOCALE_NAMES, type Locale } from '../content/i18n/locales';
import type { NavItem, NavLink } from '../content/nav';
import { portalFor } from '../content/site';
import { Brand } from './Brand';
import { LocaleLinks, LocalePicker } from './LocalePicker';

type Props = {
  locale: Locale;
  locales: Locale[];
  text: Dictionary['header'];
  homeNav: NavLink[];
  nav: NavItem[];
};

export function Header({ locale, locales, text, homeNav, nav }: Props) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<string | null>(null);
  const [floating, setFloating] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  const path = usePathname();
  const portal = portalFor(locale);
  const root = homePath(locale);
  const home = path === root;
  const items: NavItem[] = home ? homeNav : nav;
  const many = locales.length > 1 && locales.includes(locale);

  useEffect(() => {
    setOpen(false);
    setGroup(null);
  }, [path]);

  // Cuộn xuống thì thanh đầu trang thu thành viên kính nổi (như portfolio); về đầu trang thì trải đầy lại.
  useEffect(() => {
    const onScroll = () => setFloating(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Ngăn kéo mở thì khóa cuộn trang phía sau (chỉ có ngăn kéo ở màn hẹp).
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  useEffect(() => {
    if (!open && !group) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Trả focus về nút đã mở lớp đang đóng.
      const back = group ? header.current?.querySelector<HTMLButtonElement>('.top__group[aria-expanded="true"]') : null;
      setGroup(null);
      if (back?.offsetParent) return back.focus();
      setOpen(false);
      toggle.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      if (!header.current?.contains(e.target as Node)) {
        setOpen(false);
        setGroup(null);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [open, group]);

  // Máy tính có chuột (từ 1080px): rê chuột vào nhóm là mở menu con, rời đi một chút thì đóng. Chạm và bàn phím vẫn bấm để mở.
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const canHover = () => window.matchMedia('(min-width: 1080px) and (hover: hover)').matches;
  const hoverOpen = (label: string) => {
    clearTimeout(closeTimer.current);
    if (canHover()) setGroup(label);
  };
  const hoverClose = () => {
    clearTimeout(closeTimer.current);
    if (canHover()) closeTimer.current = setTimeout(() => setGroup(null), 160);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const link = (n: NavLink) => (
    <a key={n.href} href={n.href} hrefLang={n.hrefLang} aria-current={n.href === path ? 'page' : undefined} onClick={() => (setOpen(false), setGroup(null))}>
      <span>{n.label}</span>
      {n.hint && <small>{n.hint}</small>}
    </a>
  );

  const picker = many && (
    <LocalePicker locale={locale} locales={locales} label={text.language} currentLabel={fill(text.currentLanguage, { name: LOCALE_NAMES[locale] })} />
  );

  return (
    <header className={`top${home ? ' top--home' : ''}${floating ? ' top--float' : ''}`} ref={header}>
      <div className="wrap top__row">
        <Link href={root} className="brand">
          <Brand />
        </Link>
        {/* Máy tính bảng: nút ngôn ngữ nằm ngay trên thanh, không phải mở menu mới thấy. */}
        {picker && <div className="top__locale">{picker}</div>}
        <a className="top__login" href={home ? portal.register : portal.login}>
          {home ? text.register : text.login}
        </a>
        <button ref={toggle} type="button" className={open ? 'top__toggle top__toggle--open' : 'top__toggle'} aria-label={open ? text.close : text.open} aria-expanded={open} aria-controls="menu" onClick={() => setOpen((o) => !o)}>
          <span className="top__bars" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </button>
        <div className={open ? 'top__backdrop top__backdrop--open' : 'top__backdrop'} onClick={() => setOpen(false)} aria-hidden="true" />
        <nav id="menu" className={open ? 'top__nav top__nav--open' : 'top__nav'} aria-label={text.main}>
          <Link href={root} className="brand top__drawer-brand">
            <Brand />
          </Link>
          {many && <LocaleLinks locale={locale} locales={locales} label={text.language} />}
          {items.map((item, i) =>
            'links' in item ? (
              <div key={item.label} className="top__item" style={{ '--i': i } as React.CSSProperties} onPointerEnter={(e) => e.pointerType === 'mouse' && hoverOpen(item.label)} onPointerLeave={(e) => e.pointerType === 'mouse' && hoverClose()}>
                <button type="button" className="top__group" aria-expanded={group === item.label} aria-controls={`menu-${i}`} onClick={() => setGroup((g) => (g === item.label && !canHover() ? null : item.label))}>
                  {item.label}
                </button>
                <p className="top__heading">{item.label}</p>
                <div id={`menu-${i}`} className={`top__sub${item.links.length > 5 ? ' top__sub--wide' : ''}${group === item.label ? ' top__sub--open' : ''}`}>
                  {item.links.map(link)}
                </div>
              </div>
            ) : (
              link(item)
            ),
          )}
          {picker}
          <a className="top__login-wide" href={portal.login}>
            {text.login}
          </a>
          <a className="btn" href={portal.register}>
            {text.register}
          </a>
        </nav>
      </div>
    </header>
  );
}
