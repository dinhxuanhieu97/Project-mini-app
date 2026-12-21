import Link from 'next/link';
import { Steps } from '../components/Cards';
import { Cta } from '../components/Cta';
import { FaqList } from '../components/FaqList';
import { HomeStory } from '../components/HomeStory';
import { HomeBenefits } from '../components/HomeBenefits';
import { HomeTemplates } from '../components/HomeTemplates';
import './home.css';
import '@saas/ui/src/hover-action-card.css';
import { faq } from '../content/faq';
import { steps } from '../content/features';
import { freeLimits } from '../content/pricing';

export default function Home() {
  return (
    <>
      <HomeStory />
      <HomeBenefits />
      <HomeTemplates />

      <section className="section band">
        <div className="wrap">
          <h2>Bốn bước để có cửa hàng</h2>
          <Steps items={steps} />
        </div>
      </section>


      <section className="section band">
        <div className="wrap split">
          <div>
            <h2>Gói Miễn phí</h2>
            <p className="lead">Dùng không mất tiền. Cần thêm dung lượng hoặc chi nhánh thì mua riêng phần đó.</p>
            <Link className="btn btn--ghost" href="/bang-gia">
              Xem bảng giá
            </Link>
          </div>
          <dl className="limits card">
            {freeLimits.map((l) => (
              <div key={l.label}>
                <dt>{l.label}</dt>
                <dd>{l.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="section">
        <div className="wrap narrow">
          <h2>Câu hỏi thường gặp</h2>
          <FaqList items={faq.slice(0, 4)} />
          <p>
            <Link className="more" href="/faq">Xem tất cả câu hỏi</Link>
          </p>
        </div>
      </section>

      <Cta />
    </>
  );
}
