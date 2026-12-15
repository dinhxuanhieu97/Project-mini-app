import type { Metadata } from 'next';
import { Cards } from '../../components/Cards';
import { Cta } from '../../components/Cta';
import { GuideCenter } from '../../components/GuideCenter';
import { prepare } from '../../content/features';

export const metadata: Metadata = { title: 'Hướng dẫn', description: 'Hướng dẫn từng bước: tạo cửa hàng, thêm hàng, nhận đơn, đặt lịch và nhận tiền.' };

export default function Guide() {
  return (
    <>
      <GuideCenter />
      <section className="section band">
        <div className="wrap">
          <h2>Chuẩn bị trước khi bắt đầu</h2>
          <Cards items={prepare} columns={3} icon="check" />
        </div>
      </section>
      <Cta />
    </>
  );
}
