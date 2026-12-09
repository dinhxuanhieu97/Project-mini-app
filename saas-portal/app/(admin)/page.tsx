import { Overview } from '../../features/overview/components/Overview';

export default function Page() {
  return <Overview runtimeUrl={process.env.RUNTIME_URL ?? 'http://localhost:5173'} />;
}
