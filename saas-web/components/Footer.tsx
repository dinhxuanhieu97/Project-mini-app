import Link from 'next/link';
import { dictionary } from '../content/i18n';
import { fill } from '../content/i18n/fill';
import { homePath, type Locale } from '../content/i18n/locales';
import type { NavLink } from '../content/nav';
import { portalFor, site } from '../content/site';
import { Brand } from './Brand';

export function Footer({ locale, links }: { locale: Locale; links: NavLink[] }) {
  const { footer: text, nav, header } = dictionary(locale);
  const price = links.find((link) => link.href === '/bang-gia')!;
  const { hotline, zalo, email } = site.contact;
  return (
    <footer className="foot">
      <div className="wrap foot__row">
        <div className="foot__about">
          {locale === 'vi' ? (
            <p className="brand"><Brand /></p>
          ) : (
            <Link className="brand" href={homePath(locale)}><Brand /></Link>
          )}
          <p>{text.about}</p>
          {(hotline || zalo || email) && (
            <address>
              {hotline && <a href={`tel:${hotline.replace(/\s/g, '')}`}>{fill(text.hotline, { n: hotline })}</a>}
              {zalo && <a href={`https://zalo.me/${zalo.replace(/\s/g, '')}`}>{fill(text.zalo, { n: zalo })}</a>}
              {email && <a href={`mailto:${email}`}>{email}</a>}
            </address>
          )}
        </div>
        {locale === 'vi' ? nav.map(
          (item) =>
            'links' in item && (
              <nav key={item.label} aria-label={fill(text.group, { name: item.label })}>
                <p className="foot__name">{item.label}</p>
                {item.links.some((l) => l.href === '/faq') && <Link href={price.href}>{price.label}</Link>}
                {item.links.map((l) => (
                  <a key={l.href} href={l.href}>
                    {l.label}
                  </a>
                ))}
              </nav>
            ),
        ) : (
          <nav aria-label={fill(text.group, { name: header.main })}>
            {links.map((link) => (
              <a key={link.href} href={link.href} hrefLang={link.hrefLang}>{link.label}</a>
            ))}
          </nav>
        )}
      </div>
      <div className="wrap foot__end">
        <span>{fill(text.copyright, { n: 2026, name: site.name })}</span>
        <a href={portalFor(locale).login}>{text.login}</a>
      </div>
    </footer>
  );
}
