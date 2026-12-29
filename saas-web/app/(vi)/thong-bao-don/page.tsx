import type { Metadata } from 'next';
import { LandingPage } from '../../../components/LandingPage';
import { byPath } from '../../../content/pages';

const page = byPath('/thong-bao-don');
export const metadata: Metadata = { title: page.title, description: page.description };

export default function Page() {
  return <LandingPage page={page} />;
}
