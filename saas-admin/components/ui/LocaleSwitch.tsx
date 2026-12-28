'use client';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'use-intl';
import { LOCALES, LOCALE_SHORT, localeCookie, type Locale } from '../../lib/i18n/locales';
import { LocaleFlag } from './LocaleFlag';
import { MenuButton, menuItem } from './MenuButton';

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
  return (
    <MenuButton
      label={t('language') + ' · ' + t(`languages.${current}`)}
      title={t('language')}
      busy={pending}
      className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control border border-line bg-surface px-3 font-semibold hover:bg-primary-soft"
      face={
        <>
          <LocaleFlag locale={current} />
          <span className="max-[400px]:hidden">{LOCALE_SHORT[current]}</span>
        </>
      }
    >
      {(close) =>
        LOCALES.map((l) => (
          <button
            key={l}
            type="button"
            role="menuitemradio"
            aria-checked={l === current}
            lang={l}
            className={menuItem}
            onClick={() => {
              close();
              choose(l);
            }}
          >
            <LocaleFlag locale={l} />
            {t(`languages.${l}`)}
          </button>
        ))
      }
    </MenuButton>
  );
}
