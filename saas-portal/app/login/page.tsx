import { LoginForm } from '../../features/auth/components/LoginForm';
import { fetchProviders } from '../../features/auth/lib/providers-api';

export const dynamic = 'force-dynamic';

export default async function Page() {
  return <LoginForm providers={await fetchProviders()} />;
}
