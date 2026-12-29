import { HomePage } from '../../components/HomePage';
import type { Locale } from '../../content/i18n/locales';
import { homeMetadata } from '../../content/metadata';

type Props = { params: Promise<{ locale: string }> };

export const dynamicParams = false;

export async function generateMetadata({ params }: Props) {
  return homeMetadata((await params).locale as Locale);
}

export default async function Home({ params }: Props) {
  return <HomePage locale={(await params).locale as Locale} />;
}
