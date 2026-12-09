import { CONTENT_KINDS, type ContentKind } from '@saas/schema';
import { notFound } from 'next/navigation';
import { ContentManager } from '../../../../features/content/components/ContentManager';

export default async function Page({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!(CONTENT_KINDS as readonly string[]).includes(kind)) notFound();
  return <ContentManager key={kind} kind={kind as ContentKind} />;
}
