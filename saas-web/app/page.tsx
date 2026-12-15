import Link from 'next/link';
import { Cards, Steps } from '../components/Cards';
import { Cta } from '../components/Cta';
import { FaqList } from '../components/FaqList';
import { HeroDeck } from '../components/HeroDeck';
import { faq } from '../content/faq';
import { features, highlights, industries, steps } from '../content/features';
import { inGroup } from '../content/pages';
import { freeLimits } from '../content/pricing';
import { portal } from '../content/site';

const deck = inGroup('nganh').map((l) => ({ href: l.path, name: l.menu, image: `/shots/phone-${l.shot.name}.webp`, alt: l.shot.alt }));

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="wrap hero__row hero__row--deck">
          <div>
            <p className="eyebrow">Nền tảng kinh doanh và tiếp thị cho Hộ kinh doanh và doanh nghiệp</p>
            <h1>Tạo Mini App bán hàng và đặt lịch cho cửa hàng của bạn</h1>
            <p className="lead">Dựng giao diện bằng kéo thả, nhận đơn và lịch hẹn trên một trang quản trị. Không cần lập trình.</p>
            <div className="actions">
              <a className="btn" href={portal.register}>
                Tạo cửa hàng miễn phí
              </a>
              <a className="btn btn--ghost" href={portal.templates}>
                Xem kho mẫu
              </a>
            </div>
            <p className="note">Bản chạy trong Zalo đang hoàn thiện. Hiện bạn dựng và xem thử trên web, nhận đơn thật khi bản Zalo phát hành.</p>
          </div>
          <HeroDeck items={deck} />
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <h2 className="sr-only">Vì sao nên dùng</h2>
          <Cards items={highlights} columns={3} />
        </div>
      </section>

      <section id="tinh-nang" className="section">
        <div className="wrap">
          <h2>Đủ việc hằng ngày của một cửa hàng nhỏ</h2>
          <Cards items={features} columns={3} />
        </div>
      </section>

      <section className="section band">
        <div className="wrap">
          <h2>Bốn bước để có cửa hàng</h2>
          <Steps items={steps} />
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <h2>Mẫu theo ngành</h2>
          <div className="cards cards--4">
            {industries.map((i) => (
              <Link key={i.slug} className="card card--link" href={`/nganh/${i.slug}`}>
                <h3 className="card__title">{i.name}</h3>
                <p>{i.body}</p>
                <span aria-hidden="true">Xem chi tiết →</span>
              </Link>
            ))}
          </div>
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
