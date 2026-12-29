import Link from 'next/link';
import { deviceIcons } from '../content/home';
import { dictionary } from '../content/i18n';
import type { Locale } from '../content/i18n/locales';
import { portalFor } from '../content/site';
import { BrushHeading } from './Brush';
import { Icon } from './Icon';

export function HomeTry({ locale }: { locale: Locale }) {
  const { invitation, registerLabel } = dictionary(locale);
  const portal = portalFor(locale);
  return (
    <section className="section home-try home-dark home-center">
      <div className="wrap" data-fade>
        <BrushHeading text={invitation} locale={locale} />
        <p className="lead">{invitation.start}<br />{invitation.grow}</p>
        <div className="actions actions--center">
          <a className="btn" href={portal.register}>{registerLabel} <Icon name="arrow" size={18} /></a>
          <a className="btn btn--outline-light" href={portal.login}>{invitation.login}</a>
        </div>
        <p className="note">{invitation.question}{locale === 'zh-CN' ? '' : ' '}<Link href="/faq" hrefLang={locale === 'vi' ? undefined : 'vi'}>{invitation.faq}</Link></p>
        <div className="home-try__devices">
          {invitation.devices.map((label, i) => <span key={deviceIcons[i]}><Icon name={deviceIcons[i]!} size={28} />{label}</span>)}
        </div>
      </div>
    </section>
  );
}
