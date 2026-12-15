import type { Metadata } from 'next';
import { LegalText } from '../../components/LegalText';
import { PRIVACY } from '../../content/legal';

export const metadata: Metadata = { title: PRIVACY.title };

export default function Privacy() {
  return <LegalText doc={PRIVACY} />;
}
