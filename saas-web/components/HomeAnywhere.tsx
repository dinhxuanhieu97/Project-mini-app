import { dictionary } from '../content/i18n';
import type { Locale } from '../content/i18n/locales';
import { portalFor } from '../content/site';
import { BrushHeading } from './Brush';
import { Icon } from './Icon';

export function HomeAnywhere({ locale }: { locale: Locale }) {
  const { anywhere } = dictionary(locale);
  const portal = portalFor(locale);
  return (
    <section className="section home-anywhere home-dark home-center">
      <svg className="home-anywhere__contours" viewBox="-200 -210 420 420" fill="none" stroke="currentColor" aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => (
          <path key={i} transform={`rotate(${i * 1.8}) scale(${1 - i * .06})`} vectorEffect="non-scaling-stroke"
            d="M-174-128C-120-241 31-187 145-120S142-19 104 87S64 239-77 144S-236 3-174-128Z" />
        ))}
      </svg>
      <div className="wrap" data-fade>
        <BrushHeading text={anywhere} locale={locale} />
        <p className="lead">{anywhere.body}</p>
        <a className="btn" href={portal.register}>{anywhere.action} <Icon name="arrow" size={18} /></a>
      </div>
    </section>
  );
}
