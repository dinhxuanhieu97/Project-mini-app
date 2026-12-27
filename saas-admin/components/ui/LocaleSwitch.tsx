'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'use-intl';
import { LOCALES, LOCALE_SHORT, localeCookie, type Locale } from '../../lib/i18n/locales';
import { LocaleFlag } from './LocaleFlag';

function useLanguage() {
  const router = useRouter();
  const current = useLocale();
  const t = useTranslations('common');
  const [pending, start] = useTransition();
  function choose(locale: Locale) {
    document.cookie = localeCookie(locale, location.protocol === 'https:');
    // Làm mới layout và tiêu đề, giữ state và các ô nhập của màn đang mở.
    if (locale !== current) start(() => router.refresh());
  }
  return { current, t, choose, pending };
}

export function LocaleSwitch({ disabled = false }: { disabled?: boolean }) {
  const { current, t, choose, pending } = useLanguage();
  return (
    <div role="group" aria-label={t('language')} className="flex flex-wrap justify-center gap-2 border-t border-line pt-3">
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={l === current}
          disabled={disabled || pending}
          className="min-h-11 rounded-control px-2 text-sm font-medium hover:bg-canvas aria-pressed:bg-primary-soft aria-pressed:text-primary"
          onClick={() => choose(l)}
        >
          {t(`languages.${l}`)}
        </button>
      ))}
    </div>
  );
}

export function LocalePicker() {
  const { current, t, choose, pending } = useLanguage();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);
  return (
    <div ref={root} className="relative">
      <button
        type="button"
        ref={trigger}
        aria-label={t('language') + ' · ' + t(`languages.${current}`)}
        className="flex min-h-11 items-center gap-2 rounded-control border border-line bg-surface px-3 font-semibold hover:bg-primary-soft"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-busy={pending}
        onClick={() => setOpen(!open)}
      >
        <LocaleFlag locale={current} />
        {LOCALE_SHORT[current]}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={t('language')}
          className="absolute right-0 top-full z-30 mt-2 grid w-44 gap-1 rounded-card border border-line bg-surface p-2 shadow-lg"
          onKeyDown={(e) => {
            if (e.key === 'Tab') return close();
            if (e.key === 'Escape') {
              e.preventDefault();
              close();
              return;
            }
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault();
            const items = [...e.currentTarget.querySelectorAll('button')];
            const i = items.indexOf(document.activeElement as HTMLButtonElement);
            items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
          }}
        >
          {LOCALES.map((l) => (
            <button
              key={l}
              type="button"
              role="menuitemradio"
              aria-checked={l === current}
              lang={l}
              className="flex min-h-11 items-center gap-3 rounded-control px-3 hover:bg-canvas aria-checked:bg-primary-soft aria-checked:text-primary"
              onClick={() => {
                close();
                choose(l);
              }}
            >
              <LocaleFlag locale={l} />
              {t(`languages.${l}`)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
