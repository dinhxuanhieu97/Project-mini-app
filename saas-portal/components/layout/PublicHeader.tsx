'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { registerUrl, type PublicLinks } from '../../lib/public-links';
import { LocalePicker } from '../ui/LocalePicker';
import { ProductBrand } from '../ui/ProductBrand';

export function PublicHeader({ links, mode }: { links: PublicLinks['header']; mode: 'guest' | 'signed' | 'account' | 'bare' }) {
  const t = useTranslations('common.public');
  const common = useTranslations('common');
  const path = usePathname();
  const [floating, setFloating] = useState(false);
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const scroll = () => setFloating(window.scrollY > 24);
    scroll();
    window.addEventListener('scroll', scroll, { passive: true });
    const wide = window.matchMedia('(min-width: 1024px)');
    const close = () => drawer.current?.close();
    wide.addEventListener('change', close);
    return () => {
      window.removeEventListener('scroll', scroll);
      wide.removeEventListener('change', close);
    };
  }, []);

  const brand = <a className="lp-brand" href="/" aria-label={t('home')}><ProductBrand /></a>;
  const nav = links.map(({ href, label }) => <a key={href} href={href} aria-current={path === href ? 'page' : undefined}>{t(label)}</a>);
  const action =
    mode === 'guest' ? <a className="btn lp-button" href={registerUrl}>{t('createShop')}</a>
    : mode === 'signed' ? <a className="btn lp-button" href="/">{t('toShop')}</a>
    : null;

  return (
    <header className={floating ? 'lp-top lp-top--float' : 'lp-top'}>
      <div className="lp-wrap lp-top__row">
        {brand}
        <nav className="lp-nav" aria-label={t('navigation')}>{nav}</nav>
        {mode !== 'bare' && <LocalePicker signedIn={mode === 'signed'} />}
        {mode === 'guest' && <a className="lp-signin" href="/login">{common('legal.signIn')}</a>}
        {action}
        <button
          className="shell-btn lp-menu" type="button" ref={toggle} aria-label={t('openMenu')}
          aria-controls="lp-drawer" aria-haspopup="dialog" aria-expanded={open}
          onClick={() => {
            drawer.current?.showModal();
            setOpen(true);
          }}
        >
          <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M2 6h20M2 12h13M2 18h20" />
          </svg>
        </button>
      </div>
      {/* Hộp thoại gốc giữ Tab bên trong, nhận Esc và loại liên kết khỏi thứ tự Tab khi đóng. */}
      <dialog
        className="lp-drawer" id="lp-drawer" ref={drawer} aria-label={t('navigation')}
        onClose={() => {
          setOpen(false);
          toggle.current?.focus({ preventScroll: true });
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget || (e.target as Element).closest('a')) e.currentTarget.close();
        }}
      >
        <div className="lp-drawer__panel">
          <div className="lp-drawer__top">
            {brand}
            <button type="button" className="shell-btn" aria-label={common('close')} onClick={() => drawer.current?.close()}>
              <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M5 5l14 14M19 5 5 19" />
              </svg>
            </button>
          </div>
          <nav aria-label={t('navigation')}>{nav}{action}</nav>
        </div>
      </dialog>
    </header>
  );
}
