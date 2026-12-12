import type { Metadata } from 'next';
import { Cards, Steps } from '../../components/Cards';
import { Cta } from '../../components/Cta';
import { prepare, steps } from '../../content/features';

export const metadata: Metadata = { title: 'Hướng dẫn bắt đầu', description: 'Bốn bước mở cửa hàng và những thứ cần chuẩn bị.' };

export default function Guide() {
  return (
    <>
      <section className="section">
        <div className="wrap">
          <h1>Hướng dẫn bắt đầu</h1>
          <p className="lead">Chuẩn bị sẵn vài thứ thì bạn dựng xong bản đầu trong một buổi.</p>
          <Steps items={steps} />
        </div>
      </section>
      <section className="section band">
        <div className="wrap">
          <h2>Cần chuẩn bị</h2>
          <Cards items={prepare} columns={3} />
        </div>
      </section>
      <Cta />
    </>
  );
}
