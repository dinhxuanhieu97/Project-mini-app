import type { Metadata } from 'next';
import { Cta } from '../../components/Cta';
import { FaqCenter } from '../../components/FaqCenter';

export const metadata: Metadata = { title: 'Câu hỏi thường gặp', description: 'Giải đáp về chi phí, đơn hàng, đặt lịch, chuyển khoản và bảo mật.' };

export default function Faq() {
  return (
    <>
      <FaqCenter />
      <Cta />
    </>
  );
}
