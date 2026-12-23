import { notFound } from 'next/navigation';
import { CreateShop } from '../../../../features/templates/components/CreateShop';
import { LoadError } from '../../../../features/templates/components/Retry';
import { translator } from '../../../../lib/i18n/messages';
import { getLocale } from '../../../../lib/i18n/server';
import { fetchTemplate } from '../../../../features/templates/lib/templates-api';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const t = await fetchTemplate((await params).slug);
  if (t === 'missing') notFound();
  if (!t) return <LoadError message={translator(await getLocale(), 'templates')('loadOneFailed')} />;
  return (
    <div className="g-one">
      <CreateShop template={t} />
    </div>
  );
}
