'use client';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { NavIcon } from '../../../components/ui/NavIcon';
import { PLANS, type ComingSoonPage } from '../lib/catalog';

/** Banner thân thiện cho trang chưa làm (S133). */
export function ComingSoon({ page }: { page: ComingSoonPage }) {
  const t = useTranslations('soon');
  const title = useTranslations('shell')(`soon.${page.slug}`);
  return (
    <div className="stack stack--wide">
      <h1>{title}</h1>
      <div className="page-cols">
        <section className="soon" aria-labelledby="soon-title">
          <div className="soon__art" aria-hidden="true">
            <NavIcon href={`/${page.slug}`} size={40} />
          </div>
          <span className="soon__badge">{t('badge')}</span>
          <h2 id="soon-title">{t('heading', { title })}</h2>
          <p>{t(`page.${page.slug}.tagline`)}</p>
          <p className="soon__note">{t('note')}</p>
          <div className="soon__actions">
            <Link href="/" className="btn">
              {t('home')}
            </Link>
            <Link href="/addons" className="btn btn--ghost">
              {t('addons')}
            </Link>
          </div>
        </section>
        <section className="card">
          <h2 className="soon__sub">{t('planned')}</h2>
          <ul className="soon__list">
            {PLANS.map((n) => (
              <li key={n}>{t(`page.${page.slug}.plans.${n}`)}</li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
