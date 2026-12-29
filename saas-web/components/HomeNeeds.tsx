import { PhoneMockup } from '@saas/ui';
import Link from 'next/link';
import { phoneSlugs } from '../content/home';
import { dictionary } from '../content/i18n';
import type { Locale } from '../content/i18n/locales';
import { templateShot } from '../content/templates';
import { BrushHeading } from './Brush';
import { Icon } from './Icon';

export function HomeNeeds({ locale }: { locale: Locale }) {
  const { needs } = dictionary(locale);
  return (
    <section className="section home-needs">
      <div className="wrap home-pair">
        <div data-fade>
          <BrushHeading text={needs} locale={locale} />
          <p className="lead">{needs.body}</p>
          <Link className="btn" href="/trinh-dung" hrefLang={locale === 'vi' ? undefined : 'vi'}>{needs.action} <Icon name="arrow" size={18} /></Link>
        </div>
        <div className="home-needs__phones" aria-hidden="true">
          {phoneSlugs.map((slug) => (
            <div key={slug}>
              <PhoneMockup maxWidth={220}>
                <img src={templateShot(slug)} alt="" width={400} height={811} loading="lazy" />
              </PhoneMockup>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
