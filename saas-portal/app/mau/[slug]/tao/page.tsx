import { notFound } from 'next/navigation';
import { CreateShop } from '../../../../features/templates/components/CreateShop';
import { LoadError } from '../../../../features/templates/components/Retry';
import { fetchTemplate } from '../../../../features/templates/lib/templates-api';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const t = await fetchTemplate((await params).slug);
  if (t === 'missing') notFound();
  if (!t) return <LoadError message="Chưa tải được mẫu này. Kiểm tra mạng rồi thử lại." />;
  return (
    <div className="g-one">
      <CreateShop template={t} />
    </div>
  );
}
