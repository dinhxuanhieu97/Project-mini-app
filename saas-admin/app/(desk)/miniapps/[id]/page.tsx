import { MiniappDetail } from '../../../../features/customers/MiniappDetail';
import { pageTitle } from '../../../../lib/i18n/server';
export const generateMetadata = () => pageTitle('miniapps.title');
export default function Page() {
  return <MiniappDetail runtimeUrl={process.env.RUNTIME_URL ?? 'http://localhost:5173'} />;
}
