import { Builder } from '../../../features/builder/components/Builder';
import { builderMessages } from '../../../lib/i18n/page-messages';
import { PageMessages } from '../../../lib/i18n/provider';
import { getLocale } from '../../../lib/i18n/server';

export default async function Page() {
  return (
    <PageMessages messages={builderMessages(await getLocale())}>
      <Builder runtimeUrl={process.env.RUNTIME_URL ?? 'http://localhost:5173'} />
    </PageMessages>
  );
}
