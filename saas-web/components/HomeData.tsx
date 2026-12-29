import Link from 'next/link';
import { dataIcons } from '../content/home';
import { dictionary } from '../content/i18n';
import type { Locale } from '../content/i18n/locales';
import { BrushHeading } from './Brush';
import { Icon } from './Icon';

export function HomeData({ locale }: { locale: Locale }) {
  const { shopData } = dictionary(locale);
  return (
    <section className="section home-data">
      <div className="wrap home-pair">
        <div data-fade>
          <BrushHeading text={shopData} locale={locale} />
          <p className="lead">{shopData.body}</p>
          <ul className="home-checks">
            {shopData.items.map((item) => <li key={item}><Icon name="check" size={20} />{item}</li>)}
          </ul>
          <Link className="btn" href="/faq" hrefLang={locale === 'vi' ? undefined : 'vi'}>{shopData.action} <Icon name="arrow" size={18} /></Link>
        </div>
        <div className="home-data__arc" aria-hidden="true">
          <svg viewBox="0 0 500 320" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="6 7">
            <path d="M50 240a200 195 0 0 1 400 0ZM110 101l140 139 140-139M250 45v195" />
            <g fill="currentColor" stroke="none">
              <circle cx="150" cy="240" r="6" /><circle cx="320" cy="170" r="6" /><circle cx="250" cy="132" r="6" />
            </g>
          </svg>
          {dataIcons.map((name) => <span key={name}><Icon name={name} /></span>)}
          <span className="home-data__shop"><Icon name="store" /></span>
        </div>
      </div>
    </section>
  );
}
