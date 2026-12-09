import { Gallery } from '../../features/templates/components/Gallery';
import { LoadError } from '../../features/templates/components/Retry';
import { fetchTemplates } from '../../features/templates/lib/templates-api';
import { Heading } from './heading';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const templates = await fetchTemplates();
  return (
    <>
      <Heading />
      {templates ? <Gallery templates={templates} /> : <LoadError message="Chưa tải được kho mẫu. Kiểm tra mạng rồi thử lại." />}
    </>
  );
}
