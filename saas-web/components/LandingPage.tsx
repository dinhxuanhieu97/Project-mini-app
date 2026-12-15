import Link from 'next/link';
import { inGroup, type Landing } from '../content/pages';
import { portal } from '../content/site';
import { Cards, Steps } from './Cards';
import { Cta } from './Cta';
import { FaqList } from './FaqList';
import { Shot } from './Shot';

const RELATED = { 'san-pham': 'Xem thêm sản phẩm', 'giai-phap': 'Giải pháp khác', nganh: 'Ngành khác' } as const;

export function LandingPage({ page }: { page: Landing }) {
  const others = inGroup(page.group).filter((l) => l.path !== page.path);
  return (
    <>
      <section className="hero">
        <div className={page.shot.kind === 'phone' ? 'wrap hero__row' : 'wrap hero__row hero__row--screen'}>
          <div>
            <h1>{page.title}</h1>
            <p className="lead">{page.lead}</p>
            <div className="actions">
              <a className="btn" href={portal.register}>
                Tạo cửa hàng miễn phí
              </a>
              <a className="btn btn--ghost" href={page.template ? portal.template(page.template) : portal.templates}>
                {page.template ? 'Xem mẫu này' : 'Xem kho mẫu'}
              </a>
            </div>
          </div>
          <Shot shot={page.shot} />
        </div>
      </section>

      {page.problems && (
        <section className="section">
          <div className="wrap">
            <h2>Việc đang vướng</h2>
            <Cards items={page.problems} columns={3} />
          </div>
        </section>
      )}

      <section className="section band">
        <div className="wrap">
          <h2>{page.featuresTitle}</h2>
          <Cards items={page.features} columns={page.features.length === 4 ? 4 : 3} icon="check" />
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <h2>{page.stepsTitle}</h2>
          <Steps items={page.steps} />
        </div>
      </section>

      <section className="section band">
        <div className="wrap narrow">
          <h2>Câu hỏi thường gặp</h2>
          <FaqList items={page.faq} />
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <h2>{RELATED[page.group]}</h2>
          <ul className="related">
            {others.map((o) => (
              <li key={o.path}>
                <Link href={o.path}>{o.menu}</Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <Cta />
    </>
  );
}
