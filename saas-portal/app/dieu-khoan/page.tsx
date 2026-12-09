import { TERMS } from '@saas/schema';
import { LegalPage } from '../../components/ui/LegalPage';

export const metadata = { title: 'Điều khoản dịch vụ' };

export default function Page() {
  return <LegalPage doc={TERMS} />;
}
