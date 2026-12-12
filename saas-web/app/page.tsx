import Link from 'next/link';
import { Cta } from '../components/Cta';
import { FaqList } from '../components/FaqList';
import { faq } from '../content/faq';
import { features, highlights, industries, steps } from '../content/features';
import { freeLimits } from '../content/pricing';
import { portal } from '../content/site';

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="wrap hero__row">
          <div>
            <h1>Mini App bán hàng và đặt lịch cho cửa hàng của bạn</h1>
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
          <figure className="phone">
            <img src="/demo-mini-app.jpg" alt="Trang chủ Mini App của một cửa hàng spa mẫu" width={420} height={860} />
          </figure>
        </div>
      </section>

      <section className="band">
        <div className="wrap cards cards--3">
          {highlights.map((h) => (
            <article key={h.title} className="card">
              <h2 className="card__title">{h.title}</h2>
              <p>{h.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="tinh-nang" className="section">
        <div className="wrap">
          <h2>Đủ việc hằng ngày của một cửa hàng nhỏ</h2>
          <div className="cards cards--3">
            {features.map((f) => (
              <article key={f.title} className="card">
                <h3 className="card__title">{f.title}</h3>
                <p>{f.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section band">
        <div className="wrap">
          <h2>Bốn bước để có cửa hàng</h2>
          <ol className="steps">
            {steps.map((s) => (
              <li key={s.title}>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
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
