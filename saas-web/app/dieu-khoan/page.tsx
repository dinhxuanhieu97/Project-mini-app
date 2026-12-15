import type { Metadata } from 'next';
import { LegalText } from '../../components/LegalText';
import { TERMS } from '../../content/legal';

export const metadata: Metadata = { title: TERMS.title };

export default function Terms() {
  return <LegalText doc={TERMS} />;
}
