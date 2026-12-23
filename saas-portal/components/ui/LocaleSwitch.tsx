'use client';
import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'use-intl';
import { confirmLeave, discardAll } from '../../lib/dirty';
import { LOCALE_NAMES, LOCALE_SHORT, localeCookie, type Locale } from '../../lib/i18n/locales';
import { useOpenLocales } from '../../lib/i18n/provider';
import { LocaleFlag } from './LocaleFlag';

async function choose(locale: Locale, signedIn = false) {
  if (!confirmLeave()) return;
  discardAll();
  document.cookie = localeCookie(locale, window.location.protocol === 'https:');
  // Lưu vào tài khoản để thư và máy khác theo cùng ngôn ngữ. Không lưu được thì vẫn đổi ở máy này.
  if (signedIn) {
    await fetch('/api/proxy/auth/locale', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ locale }),
      signal: AbortSignal.timeout(3000),
    }).catch(() => undefined);
  }
  // Tải lại để chữ đã giữ trong màn (thông báo, lỗi) cũng đổi theo.
  window.location.reload();
}

/** Các ngôn ngữ trong menu. `signedIn`: lưu cả vào tài khoản. */
export function LocaleMenuItems({ signedIn }: { signedIn: boolean }) {
  const current = useLocale();
  return useOpenLocales().map((l) => (
    <button key={l} type="button" role="menuitemradio" aria-checked={l === current} lang={l} className="account__item" onClick={() => l !== current && void choose(l, signedIn)}>
      <LocaleFlag locale={l} />
      {LOCALE_NAMES[l]}
    </button>
  ));
}

/** Nút ngôn ngữ ở header. Có mã ngôn ngữ cạnh biểu tượng để người không đọc được tiếng đang hiện vẫn nhận ra. */
export function LocalePicker({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations('common');
  const current = useLocale();
  const many = useOpenLocales().length > 1;
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  if (!many) return null;
  return (
    <div className="locale-pick" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="shell-btn locale-pick__btn"
        aria-label={`${t('language')}: ${LOCALE_NAMES[current]}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <LocaleFlag locale={current} />
        <span className="locale-pick__code">{LOCALE_SHORT[current]}</span>
      </button>
      {open && (
        <div
          className="account__menu locale-pick__menu"
          role="menu"
          aria-label={t('language')}
          onKeyDown={(e) => {
            if (e.key === 'Tab') return setOpen(false);
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault();
            const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
            const i = items.indexOf(document.activeElement as HTMLElement);
            items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
          }}
        >
          <LocaleMenuItems signedIn={signedIn} />
        </div>
      )}
    </div>
  );
}

/** Dãy tên ngôn ngữ ở trang chưa đăng nhập. Hiện hết để ai cũng thấy ngay tiếng của mình; chỉ có tiếng Việt thì ẩn. `keep` cất chữ đang gõ trước khi trang tải lại. */
export function LocaleSwitch({ keep }: { keep?: () => void }) {
  const t = useTranslations('common');
  const current = useLocale();
  const open = useOpenLocales();
  if (open.length < 2) return null;
  return (
    <div className="locale-switch" role="group" aria-label={t('language')}>
      {open.map((l) => (
        <button key={l} type="button" lang={l} aria-pressed={l === current} onClick={() => {
            if (l === current) return;
            keep?.();
            void choose(l);
          }}>
          {LOCALE_NAMES[l]}
        </button>
      ))}
    </div>
  );
}
