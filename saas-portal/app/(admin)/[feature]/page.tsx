import { notFound } from 'next/navigation';
import { ComingSoon } from '../../../features/coming-soon/components/ComingSoon';
import { findComingSoon } from '../../../features/coming-soon/lib/catalog';

export default async function Page({ params }: { params: Promise<{ feature: string }> }) {
  const { feature } = await params;
  const page = findComingSoon(feature);
  if (!page) notFound();
  return <ComingSoon page={page} />;
}
