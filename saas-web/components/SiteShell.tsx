import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import '@saas/ui/src/phone-mockup.css';
import '../app/globals.css';
import type { ReactNode } from 'react';
import { dictionary } from '../content/i18n';
import { homePath, webLocales, type Locale } from '../content/i18n/locales';
import { homeLinks } from '../content/nav';
import { site } from '../content/site';
import { BackToTop } from './BackToTop';
import { Footer } from './Footer';
import { Header } from './Header';
import { homeLoadingScript } from './HomeLoader';
import { JsonLd } from './JsonLd';

type Props = { locale: Locale; children: ReactNode };

export function SiteBody({ locale, children }: Props) {
  const t = dictionary(locale);
  const links = homeLinks(t.homeNav, locale);
  const path = homePath(locale);
  const url = locale === 'vi' ? site.url : site.url + path;
  return (
    <body>
      <script dangerouslySetInnerHTML={{ __html: homeLoadingScript(locale) }} />
      <JsonLd data={{ '@context': 'https://schema.org', '@graph': [{ '@type': 'Organization', name: site.name, url: site.url }, { '@type': 'WebSite', name: site.name, url, inLanguage: locale }] }} />
      <a className="skip" href="#noi-dung">
        {t.skip}
      </a>
      <Header locale={locale} locales={webLocales} text={t.header} homeNav={links} nav={locale === 'vi' ? t.nav : []} />
      <main id="noi-dung">{children}</main>
      <Footer locale={locale} links={links} />
      <BackToTop label={t.backToTop} />
    </body>
  );
}

export function SiteShell({ locale, children }: Props) {
  return (
    // Script màn chờ gắn data-loading vào <html> trước khi React chạy.
    <html lang={locale} suppressHydrationWarning>
      <SiteBody locale={locale}>{children}</SiteBody>
    </html>
  );
}
