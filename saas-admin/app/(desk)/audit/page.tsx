import { Audit } from '../../../features/team/Audit';
import { pageTitle } from '../../../lib/i18n/server';
export const generateMetadata = () => pageTitle('shell.audit');
export default function Page() { return <Audit />; }
