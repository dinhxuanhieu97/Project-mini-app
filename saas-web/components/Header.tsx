'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { nav, type NavLink } from '../content/nav';
import { portal, site } from '../content/site';

export function Header() {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  const path = usePathname();

  useEffect(() => {
    setOpen(false);
    setGroup(null);
  }, [path]);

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

  const link = (n: NavLink) => (
    <a key={n.href} href={n.href} aria-current={n.href === path ? 'page' : undefined} onClick={() => (setOpen(false), setGroup(null))}>
      <span>{n.label}</span>
      {n.hint && <small>{n.hint}</small>}
    </a>
  );

  return (
    <header className="top" ref={header}>
      <div className="wrap top__row">
        <Link href="/" className="brand">
          <span className="brand__mark" aria-hidden="true">
            M
          </span>
          {site.name}
        </Link>
        {/* Màn hẹp: đăng nhập nằm ngoài menu để không phải mở Menu mới thấy. */}
        <a className="top__login" href={portal.login}>
          Đăng nhập
        </a>
        <button ref={toggle} type="button" className="top__toggle" aria-expanded={open} aria-controls="menu" onClick={() => setOpen((o) => !o)}>
          Menu
        </button>
        <div className={open ? 'top__backdrop top__backdrop--open' : 'top__backdrop'} onClick={() => setOpen(false)} aria-hidden="true" />
        <nav id="menu" className={open ? 'top__nav top__nav--open' : 'top__nav'} aria-label="Điều hướng chính">
          <Link href="/" className="brand top__drawer-brand">
            <span className="brand__mark" aria-hidden="true">
              M
            </span>
            {site.name}
          </Link>
          <button type="button" className="top__close" aria-label="Đóng menu" onClick={() => (setOpen(false), toggle.current?.focus())}>
            <span aria-hidden="true" />
          </button>
          {nav.map((item, i) =>
            'links' in item ? (
              <div key={item.label} className="top__item" style={{ '--i': i } as React.CSSProperties}>
                <button type="button" className="top__group" aria-expanded={group === item.label} aria-controls={`menu-${i}`} onClick={() => setGroup((g) => (g === item.label ? null : item.label))}>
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
          <a className="top__login-wide" href={portal.login}>
            Đăng nhập
          </a>
          <a className="btn" href={portal.register}>
            Tạo cửa hàng
          </a>
        </nav>
      </div>
    </header>
  );
}
