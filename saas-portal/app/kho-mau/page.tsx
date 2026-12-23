import { SwitchTemplate } from '../../features/builder/components/SwitchTemplate';
import { Gallery } from '../../features/templates/components/Gallery';
import { LoadError } from '../../features/templates/components/Retry';
import { fetchTemplates } from '../../features/templates/lib/templates-api';
import { translator } from '../../lib/i18n/messages';
import { builderMessages } from '../../lib/i18n/page-messages';
import { PageMessages } from '../../lib/i18n/provider';
import { getLocale } from '../../lib/i18n/server';
import { Heading } from './heading';

export const dynamic = 'force-dynamic';

/** `?doi=1`: cửa hàng đang có đổi sang mẫu khác (nút "Đổi mẫu" ở trang Giao diện). */
export default async function Page({ searchParams }: { searchParams: Promise<{ doi?: string }> }) {
  const [templates, { doi }, locale] = await Promise.all([fetchTemplates(), searchParams, getLocale()]);
  if (!templates) return <LoadError message={translator(locale, 'templates')('loadFailed')} />;
  if (doi) {
    return (
      <PageMessages messages={builderMessages(locale)}>
        <SwitchTemplate templates={templates} />
      </PageMessages>
    );
  }
  return (
    <>
      <Heading />
      <Gallery templates={templates} />
    </>
  );
}
