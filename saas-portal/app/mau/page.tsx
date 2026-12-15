import { SwitchTemplate } from '../../features/builder/components/SwitchTemplate';
import { Gallery } from '../../features/templates/components/Gallery';
import { LoadError } from '../../features/templates/components/Retry';
import { fetchTemplates } from '../../features/templates/lib/templates-api';
import { Heading } from './heading';

export const dynamic = 'force-dynamic';

/** `?doi=1`: cửa hàng đang có đổi sang mẫu khác (nút "Đổi mẫu" ở trang Giao diện). */
export default async function Page({ searchParams }: { searchParams: Promise<{ doi?: string }> }) {
  const [templates, { doi }] = await Promise.all([fetchTemplates(), searchParams]);
  if (!templates) return <LoadError message="Chưa tải được kho mẫu. Kiểm tra mạng rồi thử lại." />;
  if (doi) return <SwitchTemplate templates={templates} />;
  return (
    <>
      <Heading />
      <Gallery templates={templates} />
    </>
  );
}
