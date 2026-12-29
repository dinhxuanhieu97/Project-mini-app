import Link from 'next/link';
import { addonPlan, freeItems } from '../content/home';
import { dictionary } from '../content/i18n';
import { fill } from '../content/i18n/fill';
import type { Locale } from '../content/i18n/locales';
import { ADDON_MONTHS, vnd } from '../content/pricing';
import { portalFor } from '../content/site';
import { BrushHeading } from './Brush';
import { Icon } from './Icon';

export function HomePlans({ locale }: { locale: Locale }) {
  const { plans, registerLabel } = dictionary(locale);
  const portal = portalFor(locale);
  const extra = [addonPlan('storage', plans, locale), addonPlan('branch', plans, locale)];
  return (
    <section className="section home-plans">
      <div className="wrap">
        <div className="home-center" data-fade>
          <BrushHeading text={plans} locale={locale} />
          <p className="lead">{plans.body}</p>
        </div>
        <div className="home-plans__grid">
          <article className="home-plan home-dark" data-fade>
            <h3>{plans.free.title}</h3>
            <p className="home-plan__price">{vnd(0, locale)}</p>
            <p>{plans.free.body}</p>
            <ul className="home-checks">
              {freeItems(plans).map((item) => <li key={item}><Icon name="check" size={19} />{item}</li>)}
            </ul>
            <a className="btn" href={portal.register}>{registerLabel} <Icon name="arrow" size={18} /></a>
          </article>
          {extra.map((plan) => (
            <article className="home-plan" data-fade key={plan.title}>
              <h3>{plan.title}</h3>
              <p className="home-plan__price">
                {locale === 'zh-CN'
                  ? <>{plan.price}<small>{plans.from}</small></>
                  : <><small>{plans.from}</small> {plan.price}</>}
              </p>
              <p>{plan.body}</p>
              <ul className="home-checks">
                {plan.items.map(({ name, price }) => (
                  <li key={name}><Icon name="check" size={19} /><span>{name}</span> <strong>{price}</strong></li>
                ))}
              </ul>
              <Link className="btn btn--ghost" href="/bang-gia" hrefLang={locale === 'vi' ? undefined : 'vi'}>{plans.action}</Link>
            </article>
          ))}
        </div>
        <p className="note home-center" data-fade>{fill(plans.note, { n: ADDON_MONTHS })}</p>
      </div>
    </section>
  );
}
