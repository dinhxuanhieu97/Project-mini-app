import type { Metadata } from 'next';
import { LandingPage } from '../../../../components/LandingPage';
import { byPath, inGroup } from '../../../../content/pages';

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => inGroup('giai-phap').map((l) => ({ slug: l.path.split('/').pop()! }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = byPath(`/giai-phap/${(await params).slug}`);
  return { title: page.title, description: page.description };
}

export default async function Page({ params }: Props) {
  return <LandingPage page={byPath(`/giai-phap/${(await params).slug}`)} />;
}
