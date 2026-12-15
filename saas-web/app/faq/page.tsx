import type { Metadata } from 'next';
import { Cta } from '../../components/Cta';
import { FaqCenter } from '../../components/FaqCenter';
import { JsonLd } from '../../components/JsonLd';
import { faq } from '../../content/faq';

export const metadata: Metadata = { title: 'Câu hỏi thường gặp', description: 'Giải đáp về chi phí, đơn hàng, đặt lịch, chuyển khoản và bảo mật.' };

export default function Faq() {
  return (
    <>
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }} />
      <FaqCenter />
      <Cta />
    </>
  );
}
