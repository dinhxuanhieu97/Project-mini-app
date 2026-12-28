import { Directory } from '../../../features/customers/Directory';
import { pageTitle } from '../../../lib/i18n/server';
export const generateMetadata = () => pageTitle('customers.users');
export default function Page() {
  return <Directory kind="users" />;
}
