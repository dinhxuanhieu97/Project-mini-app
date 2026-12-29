'use client';

import { useEffect, useRef, useState } from 'react';
import { homePath, LOCALE_NAMES, LOCALE_SHORT, type Locale } from '../content/i18n/locales';
import { LocaleFlag } from './LocaleFlag';

type Props = { locale: Locale; locales: Locale[]; label: string };

export function LocaleLinks({ locale, locales, label }: Props) {
  return (
    <div className="locale-links" role="group" aria-label={label}>
      {locales.map((l) => (
        <a key={l} href={homePath(l)} lang={l} hrefLang={l} aria-current={l === locale ? 'true' : undefined}>
          <LocaleFlag locale={l} />
          {LOCALE_NAMES[l]}
        </a>
      ))}
    </div>
  );
}

export function LocalePicker({ currentLabel, ...props }: Props & { currentLabel: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLAnchorElement>('a[aria-current]')?.focus();
    const closeOutside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', closeOutside);
    window.addEventListener('focusin', closeOutside);
    return () => {
      window.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('focusin', closeOutside);
    };
  }, [open]);

  return (
    <div
      className="locale-pick"
      ref={root}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.preventDefault();
          setOpen(false);
          trigger.current?.focus();
        }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        if (!open) return setOpen(true);
        const links = [...event.currentTarget.querySelectorAll('a')];
        const i = links.findIndex((link) => link === document.activeElement);
        links[(i + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length]?.focus();
      }}
    >
      <button ref={trigger} type="button" aria-label={currentLabel} aria-expanded={open} onClick={() => setOpen(!open)}>
        <LocaleFlag locale={props.locale} />
        {LOCALE_SHORT[props.locale]}
      </button>
      {open && <LocaleLinks {...props} />}
    </div>
  );
}
