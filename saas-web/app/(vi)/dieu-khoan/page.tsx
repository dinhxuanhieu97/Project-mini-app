import type { Metadata } from 'next';
import { LegalText } from '../../../components/LegalText';
import { TERMS } from '../../../content/legal';

export const metadata: Metadata = { title: TERMS.title, description: 'Điều khoản sử dụng dịch vụ tạo Mini App bán hàng và đặt lịch dành cho cửa hàng.' };

export default function Terms() {
  return <LegalText doc={TERMS} />;
}
