import type { Metadata } from 'next';
import { LegalText } from '../../../components/LegalText';
import { PRIVACY } from '../../../content/legal';

export const metadata: Metadata = { title: PRIVACY.title, description: 'Cách dữ liệu của chủ cửa hàng và khách hàng được thu thập, sử dụng và bảo vệ trên nền tảng Mini App.' };

export default function Privacy() {
  return <LegalText doc={PRIVACY} />;
}
