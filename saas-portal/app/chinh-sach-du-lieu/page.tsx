import { PRIVACY } from '@saas/schema';
import { LegalPage } from '../../components/ui/LegalPage';

export const metadata = { title: 'Chính sách dữ liệu' };

export default function Page() {
  return <LegalPage doc={PRIVACY} />;
}
