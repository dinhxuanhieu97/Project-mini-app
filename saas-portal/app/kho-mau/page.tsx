import { redirect } from 'next/navigation';
import { Gallery } from '../../features/templates/components/Gallery';
import { LoadError } from '../../features/templates/components/Retry';
import { fetchTemplates } from '../../features/templates/lib/templates-api';
import { translator } from '../../lib/i18n/messages';
import { getLocale } from '../../lib/i18n/server';
import { Heading } from './heading';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ doi?: string }> }) {
  // `?doi=1` là trang Đổi mẫu riêng trước đây; link đã lưu vẫn dùng được.
  if ((await searchParams).doi) redirect('/kho-mau');
  const [templates, locale] = await Promise.all([fetchTemplates(), getLocale()]);
  if (!templates) return <LoadError message={translator(locale, 'templates')('loadFailed')} />;
  return (
    <>
      <Heading />
      <Gallery templates={templates} />
    </>
  );
}
