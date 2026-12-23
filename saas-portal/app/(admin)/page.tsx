import { Overview } from '../../features/overview/components/Overview';
import { overviewMessages } from '../../lib/i18n/page-messages';
import { PageMessages } from '../../lib/i18n/provider';
import { getLocale } from '../../lib/i18n/server';

export default async function Page() {
  return (
    <PageMessages messages={overviewMessages(await getLocale())}>
      <Overview runtimeUrl={process.env.RUNTIME_URL ?? 'http://localhost:5173'} />
    </PageMessages>
  );
}
