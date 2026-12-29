import type { T } from '../../lib/i18n/messages';
import type { PublicLinks } from '../../lib/public-links';
import { ProductBrand } from '../ui/ProductBrand';

export function PublicFooter({ columns, t }: { columns: PublicLinks['footer']; t: T<'common'> }) {
  return (
    <footer className="lp-footer">
      <div className="lp-wrap">
        <div className="lp-footer__row">
          <div className="lp-footer__about">
            <a href="/"><ProductBrand /></a>
            <p>{t('public.about')}</p>
          </div>
          {(['product', 'support', 'legal'] as const).map((key) => columns[key].length > 0 && (
            <nav key={key} aria-labelledby={`lp-${key}`}>
              <h2 id={`lp-${key}`}>{t(`public.${key}`)}</h2>
              {columns[key].map(({ href, label }) => (
                <a key={href} href={href}>{label === 'terms' || label === 'privacy' ? t(`legal.${label}`) : t(`public.${label}`)}</a>
              ))}
            </nav>
          ))}
        </div>
        <div className="lp-footer__end">{t('public.copyright', { year: String(new Date().getFullYear()) })}</div>
      </div>
    </footer>
  );
}
