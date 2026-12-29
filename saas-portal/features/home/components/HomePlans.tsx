import { createFormat } from '../../../lib/i18n/format';
import type { Locale } from '../../../lib/i18n/locales';
import { translator } from '../../../lib/i18n/messages';
import { registerUrl, type PublicLinks } from '../../../lib/public-links';
import { formatBytes } from '../../entitlements/lib/usage';
import { creditToVnd } from '../../wallet/lib/wallet';
import { addonMonths, addonPlans, freePlan } from '../lib/home';
import { Brush } from './Brush';
import { Icon } from './Icon';

export function HomePlans({ locale, pricing }: { locale: Locale; pricing: PublicLinks['pricing'] }) {
  const t = translator(locale, 'home');
  const entitlements = translator(locale, 'entitlements');
  const format = createFormat(locale);
  const amount = formatBytes(freePlan.storageBytes, format);
  const limits = [
    t('plan.limits.storage', { amount }),
    t('plan.limits.products', { n: freePlan.products }),
    t('plan.limits.each', { n: freePlan.perKind }),
    t('plan.limits.branches', { n: freePlan.branches }),
  ];
  const extras = [
    { kind: 'storage', body: t('plan.storage.body', { amount }) },
    { kind: 'branch', body: t('plan.branch.body', { n: freePlan.branches }) },
  ] as const;

  return (
    <section className="lp-section lp-plans" aria-labelledby="plans-title">
      <div className="lp-wrap">
        <div className="lp-plans__intro">
          <h2 id="plans-title">{t.rich('plan.title', { mark: (text) => <Brush>{text}</Brush> })}</h2>
          <p className="lp-lead">{t('plan.body')}</p>
        </div>
        <div className="lp-plans__grid">
          <article className="lp-plan lp-plan--free">
            <h3>{t('plan.free.title')}</h3>
            <p className="lp-plan__price">{format.vnd(0)}</p>
            <p>{t('plan.free.body')}</p>
            <ul className="lp-checks" role="list">
              {limits.map((item) => <li key={item}><Icon name="check" size={19} />{item}</li>)}
            </ul>
            <a className="btn lp-button" href={registerUrl}>{t('register')} <Icon name="arrow" size={18} /></a>
          </article>
          {extras.map(({ kind, body }) => {
            const items = addonPlans[kind];
            const price = creditToVnd(Math.min(...items.map(([, credit]) => credit)), format);
            return (
              <article className="lp-plan" key={kind}>
                <h3>{t(`plan.${kind}.title`)}</h3>
                <p className="lp-plan__price">{t.rich('plan.price', { price, small: (text) => <small>{text}</small> })}</p>
                <p>{body}</p>
                <ul className="lp-checks" role="list">
                  {items.map(([key, credit]) => (
                    <li key={key}>
                      <Icon name="check" size={19} />
                      <span>{entitlements(`addon.${key}`)}</span>
                      <strong>{creditToVnd(credit, format)}</strong>
                    </li>
                  ))}
                </ul>
                {pricing && <a className="btn btn--ghost lp-button" href={pricing}>{t('plan.details')}</a>}
              </article>
            );
          })}
        </div>
        <p className="lp-note">{t('plan.note', { n: addonMonths })}</p>
      </div>
    </section>
  );
}
