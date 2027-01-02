'use client';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'use-intl';
import { LOCALES, LOCALE_SHORT, localeCookie, type Locale } from '../../lib/i18n/locales';
import { LocaleFlag } from './LocaleFlag';
import { MenuButton, menuItem } from './MenuButton';

export function LocalePicker() {
  const router = useRouter();
  const current = useLocale();
  const t = useTranslations('common');
  const [pending, start] = useTransition();
  function choose(locale: Locale) {
    document.cookie = localeCookie(locale, location.protocol === 'https:');
    // Làm mới layout và tiêu đề, giữ state và các ô nhập của màn đang mở.
    if (locale !== current) start(() => router.refresh());
  }
  return (
    <MenuButton
      label={`${t('language')}: ${t(`languages.${current}`)}`}
      title={t('language')}
      busy={pending}
      className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control border border-line bg-surface px-3 font-semibold hover:bg-primary-soft aria-expanded:border-primary aria-expanded:text-primary max-[400px]:px-0"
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
