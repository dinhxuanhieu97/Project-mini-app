import './home.css';
import type { Metadata } from 'next';
import { PublicFrame } from '../../components/layout/PublicFrame';
import { Home } from '../../features/home/components/Home';
import { ReturnToShop } from '../../features/home/components/ReturnToShop';
import { translator } from '../../lib/i18n/messages';
import { homeMessages } from '../../lib/i18n/page-messages';
import { PageMessages } from '../../lib/i18n/provider';
import { getLocale } from '../../lib/i18n/server';
import { publicLinks } from '../../lib/public-links';
import { siteUrl } from '../../lib/site-url';

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(await getLocale(), 'home');
  return { title: t('title'), description: t('lead'), robots: { index: false, follow: false } };
}

export default async function Page() {
  const locale = await getLocale();
  const links = publicLinks(siteUrl());
  return (
    <PublicFrame main="lp-home">
      <ReturnToShop />
      <PageMessages messages={homeMessages(locale)}>
        <Home locale={locale} links={links} />
      </PageMessages>
    </PublicFrame>
  );
}
