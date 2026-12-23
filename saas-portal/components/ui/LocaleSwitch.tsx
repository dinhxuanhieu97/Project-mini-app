'use client';
import { useLocale, useTranslations } from 'use-intl';
import { confirmLeave, discardAll } from '../../lib/dirty';
import { LOCALE_NAMES, localeCookie, type Locale } from '../../lib/i18n/locales';
import { useOpenLocales } from '../../lib/i18n/provider';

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

/** Các ngôn ngữ trong menu tài khoản. */
export function LocaleMenuItems() {
  const current = useLocale();
  return useOpenLocales().map((l) => (
    <button key={l} type="button" role="menuitemradio" aria-checked={l === current} lang={l} className="account__item" onClick={() => l !== current && void choose(l, true)}>
      {LOCALE_NAMES[l]}
    </button>
  ));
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
