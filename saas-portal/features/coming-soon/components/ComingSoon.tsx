import Link from 'next/link';
import { NavIcon } from '../../../components/ui/NavIcon';
import type { ComingSoonPage } from '../lib/catalog';

/** Banner thân thiện cho trang chưa làm (S133). */
export function ComingSoon({ page }: { page: ComingSoonPage }) {
  return (
    <div className="stack stack--wide">
      <h1>{page.title}</h1>
      <div className="page-cols">
        <section className="soon" aria-labelledby="soon-title">
          <div className="soon__art" aria-hidden="true">
            <NavIcon href={`/${page.slug}`} size={40} />
          </div>
          <span className="soon__badge">Đang phát triển</span>
          <h2 id="soon-title">Tính năng {page.title} sắp ra mắt</h2>
          <p>{page.tagline}</p>
          <p className="soon__note">Chúng mình đang hoàn thiện phần này. Các tính năng khác của Portal vẫn dùng bình thường.</p>
          <div className="soon__actions">
            <Link href="/" className="btn">
              Về Tổng quan
            </Link>
            <Link href="/addons" className="btn btn--ghost">
              Xem Kho tiện ích
            </Link>
          </div>
        </section>
        <section className="card">
          <h2 className="soon__sub">Dự kiến làm được</h2>
          <ul className="soon__list">
            {page.plans.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
