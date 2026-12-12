import type { Metadata } from 'next';
import { Cta } from '../../components/Cta';
import { FaqList } from '../../components/FaqList';
import { faq } from '../../content/faq';

export const metadata: Metadata = { title: 'Câu hỏi thường gặp' };

export default function Faq() {
  return (
    <>
      <section className="section">
        <div className="wrap narrow">
          <h1>Câu hỏi thường gặp</h1>
          <FaqList items={faq} />
        </div>
      </section>
      <Cta />
    </>
  );
}
