import { Builder } from '../../../features/builder/components/Builder';

export default function Page() {
  return <Builder runtimeUrl={process.env.RUNTIME_URL ?? 'http://localhost:5173'} />;
}
