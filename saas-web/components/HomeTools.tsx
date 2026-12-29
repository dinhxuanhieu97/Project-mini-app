import Link from 'next/link';
import { dictionary } from '../content/i18n';
import type { Locale } from '../content/i18n/locales';
import { BrushHeading } from './Brush';
import { Icon } from './Icon';

export function HomeTools({ locale }: { locale: Locale }) {
  const { tools } = dictionary(locale);
  return (
    <section className="section home-tools home-dark">
      <svg className="home-tools__waves" viewBox="0 0 1200 440" preserveAspectRatio="none" fill="none" stroke="currentColor" aria-hidden="true">
        {Array.from({ length: 19 }, (_, i) => (
          <path key={i} d={`M0 ${100 + i * 11} C240 ${-150 + i * 36} 390 ${640 - i * 30} 635 ${290 + i * 5} S910 ${-190 + i * 22} 1200 ${85 + i * 17}`} />
        ))}
      </svg>
      <div className="wrap home-pair">
        <div data-fade>
          <BrushHeading text={tools} locale={locale} />
          <p className="lead">{tools.body}</p>
          <Link className="btn" href="/huong-dan" hrefLang={locale === 'vi' ? undefined : 'vi'}>{tools.action} <Icon name="arrow" size={18} /></Link>
        </div>
        <div className="home-tools__orbit">
          <div className="home-tools__ring">
            <svg viewBox="0 0 500 500" fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="6 7" aria-hidden="true">
              <circle cx="250" cy="250" r="195" />
              <path d="M250 250V55M250 250L435 190M250 250L365 408M250 250L135 408M250 250L65 190" />
            </svg>
            {tools.labels.map((label) => <span key={label}>{label}</span>)}
          </div>
          <strong>{tools.shop}</strong>
        </div>
      </div>
    </section>
  );
}
