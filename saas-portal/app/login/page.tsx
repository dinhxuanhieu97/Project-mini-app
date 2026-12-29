import { LoginForm } from '../../features/auth/components/LoginForm';
import { fetchProviders } from '../../features/auth/lib/providers-api';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [providers, query] = await Promise.all([fetchProviders(), searchParams]);
  return <LoginForm providers={providers} register={query['che-do'] === 'dang-ky'} />;
}
