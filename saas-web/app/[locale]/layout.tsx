import type { ReactNode } from 'react';
import { SiteShell } from '../../components/SiteShell';
import { LOCALES, type Locale } from '../../content/i18n/locales';
import { siteMetadata } from '../../content/metadata';

type Props = { params: Promise<{ locale: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => LOCALES.filter((locale) => locale !== 'vi').map((locale) => ({ locale }));

export async function generateMetadata({ params }: Props) {
  return siteMetadata((await params).locale as Locale);
}

export default async function RootLayout({ children, params }: Props & { children: ReactNode }) {
  return <SiteShell locale={(await params).locale as Locale}>{children}</SiteShell>;
}
