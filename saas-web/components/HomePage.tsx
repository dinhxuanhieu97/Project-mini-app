import Link from 'next/link';
import { FaqList } from './FaqList';
import { HomeAnywhere } from './HomeAnywhere';
import { HomeData } from './HomeData';
import { HomeLoader } from './HomeLoader';
import { HomeMotion } from './HomeMotion';
import { HomeNeeds } from './HomeNeeds';
import { HomePlans } from './HomePlans';
import { HomeRoadmap } from './HomeRoadmap';
import { HomeTemplates } from './HomeTemplates';
import { HomeTools } from './HomeTools';
import { HomeTry } from './HomeTry';
import { HomeVideo } from './HomeVideo';
import { HomeVoices } from './HomeVoices';
import { HomeWorkspace } from './HomeWorkspace';
import { Icon } from './Icon';
import { dictionary } from '../content/i18n';
import { fill } from '../content/i18n/fill';
import type { Locale } from '../content/i18n/locales';
import { portalFor } from '../content/site';
import { templates } from '../content/templates';
import '@fontsource/be-vietnam-pro/800.css';
import '@saas/ui/src/hover-action-card.css';
import '../app/home.css';

export function HomePage({ locale }: { locale: Locale }) {
  const t = dictionary(locale);
  const portal = portalFor(locale);
  return (
    <div className="home">
      <HomeLoader label={t.loading} />
      <HomeMotion />
      <section className="home-hero home-dark">
        <div className="wrap home-hero__grid">
          <div>
            <h1>{t.hero.title}{locale === 'zh-CN' ? '' : ' '}<span>{t.hero.mark}</span></h1>
            <p className="lead">{t.hero.body}</p>
            <div className="actions">
              <a className="btn" href={portal.register}>{t.registerLabel} <Icon name="arrow" size={18} /></a>
              <a className="btn btn--outline-light" href={portal.templates}>{fill(t.hero.templates, { n: templates.length })}</a>
            </div>
            <p className="note">{t.hero.note}</p>
          </div>
          <HomeVideo locale={locale} text={t.video} />
        </div>
      </section>

      <HomeTemplates locale={locale} text={t.templates} />
      <HomeWorkspace locale={locale} text={t.workspace} />
      <HomeRoadmap text={t.roadmap} />
      <HomePlans locale={locale} />
      <HomeNeeds locale={locale} />
      <HomeAnywhere locale={locale} />
      <HomeData locale={locale} />
      <HomeTools locale={locale} />
      <HomeVoices locale={locale} />

      <section className="section band">
        <div className="wrap home-faq" data-fade>
          <h2>{t.faq.title}</h2>
          <FaqList items={t.faq.items} />
          <Link className="more" href="/faq" hrefLang={locale === 'vi' ? undefined : 'vi'}>{t.faq.more}</Link>
        </div>
      </section>

      <HomeTry locale={locale} />
    </div>
  );
}
