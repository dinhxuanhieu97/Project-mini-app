import type { Locale } from '../../../lib/i18n/locales';
import { translator, type T } from '../../../lib/i18n/messages';
import { registerUrl, type PublicLinks } from '../../../lib/public-links';
import { features, highlights, industries, questions, slides, steps, templateUrl } from '../lib/home';
import { HeroDeck } from './HeroDeck';
import { HomePlans } from './HomePlans';
import { Icon } from './Icon';
import { Roadmap } from './Roadmap';

function Cards({ items, t }: { items: typeof highlights | typeof features; t: T<'home'> }) {
  return (
    <div className="lp-grid">
      {items.map(([key, icon]) => (
        <article key={key} className="lp-card">
          <span className="lp-badge"><Icon name={icon} /></span>
          <h3>{t(`cards.${key}.title`)}</h3>
          <p>{t(`cards.${key}.body`)}</p>
        </article>
      ))}
    </div>
  );
}

export function Home({ locale, links }: { locale: Locale; links: PublicLinks }) {
  const t = translator(locale, 'home');
  const templates = translator(locale, 'templates');
  // Chỉ gửi tên tám mẫu sang trình duyệt, không cần nạp cả nhóm chữ Kho mẫu.
  const items = slides.map((slug) => ({ slug, name: templates(`catalog.${slug}.name`) }));
  const actions = (
    <div className="lp-actions">
      <a className="btn lp-button" href={registerUrl}>{t('register')}</a>
      <a className="btn btn--ghost lp-button" href="/kho-mau">{translator(locale, 'auth')('login.templates')}</a>
    </div>
  );

  return (
    <>
      <section className="lp-hero">
        <div className="lp-wrap lp-hero__row">
          <div>
            <p className="lp-eyebrow">{t('eyebrow')}</p>
            <h1>{t('heading')}</h1>
            <p className="lp-lead">{t('lead')}</p>
            {actions}
            <p className="lp-note">{t('note')}</p>
          </div>
          <HeroDeck items={items} />
        </div>
      </section>

      <section className="lp-band lp-highlights">
        <div className="lp-wrap">
          <h2 className="sr-only">{t('highlights')}</h2>
          <Cards items={highlights} t={t} />
        </div>
      </section>

      <section id="tinh-nang" className="lp-section">
        <div className="lp-wrap">
          <h2>{t('features')}</h2>
          <Cards items={features} t={t} />
        </div>
      </section>

      <Roadmap title={t('stepsTitle')} steps={steps.map((key) => ({ title: t(`steps.${key}.title`), body: t(`steps.${key}.body`) }))} />

      <section className="lp-section">
        <div className="lp-wrap">
          <h2>{t('industriesTitle')}</h2>
          <div className="lp-grid lp-four">
            {industries.map((slug) => (
              <a key={slug} className="lp-card lp-industry" href={templateUrl(slug)}>
                <h3>{t(`industries.${slug}.title`)}</h3>
                <p>{t(`industries.${slug}.body`)}</p>
                <span aria-hidden="true">{t('details')} &rarr;</span>
              </a>
            ))}
          </div>
        </div>
      </section>

      <HomePlans locale={locale} pricing={links.pricing} />

      <section className="lp-section">
        <div className="lp-wrap lp-faq">
          <h2>{translator(locale, 'common')('public.faq')}</h2>
          {questions.map((key) => (
            <details key={key}>
              <summary>{t(`faq.${key}.q`)}</summary>
              <p>{t(`faq.${key}.a`)}</p>
            </details>
          ))}
          {links.faq && <a href={links.faq}>{t('allQuestions')}</a>}
        </div>
      </section>

      <section className="lp-cta">
        <div className="lp-wrap">
          <h2>{t('cta.title')}</h2>
          <p>{t('cta.body')}</p>
          {actions}
        </div>
      </section>
    </>
  );
}
