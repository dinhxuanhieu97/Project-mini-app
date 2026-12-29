import '@fontsource/be-vietnam-pro/vietnamese-400.css';
import '@fontsource/be-vietnam-pro/vietnamese-500.css';
import '@fontsource/be-vietnam-pro/vietnamese-600.css';
import '@fontsource/be-vietnam-pro/vietnamese-700.css';
import '@fontsource/be-vietnam-pro/latin-400.css';
import '@fontsource/be-vietnam-pro/latin-500.css';
import '@fontsource/be-vietnam-pro/latin-600.css';
import '@fontsource/be-vietnam-pro/latin-700.css';
import '@saas/blocks/src/blocks.css';
import './gallery.css';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { PublicFrame } from '../../components/layout/PublicFrame';
import { GalleryFrame } from '../../features/templates/components/GalleryFrame';
import { SIGNED_COOKIE } from '../../lib/guest-home';
import { translator } from '../../lib/i18n/messages';
import { templateMessages } from '../../lib/i18n/page-messages';
import { PageMessages } from '../../lib/i18n/provider';
import { getLocale } from '../../lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale(), 'templates')('pageTitle') };
}

export default async function Layout({ children }: { children: ReactNode }) {
  const hint = !!(await cookies()).get(SIGNED_COOKIE)?.value;
  const guest = (
    <PublicFrame main="g-page">
      <div className="g-wrap">{children}</div>
    </PublicFrame>
  );
  return (
    <PageMessages messages={templateMessages(await getLocale())}>
      <GalleryFrame guest={guest} hint={hint}>{children}</GalleryFrame>
    </PageMessages>
  );
}
