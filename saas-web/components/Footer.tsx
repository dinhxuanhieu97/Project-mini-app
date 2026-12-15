import Link from 'next/link';
import { nav } from '../content/nav';
import { portal, site } from '../content/site';

export function Footer() {
  const { hotline, zalo, email } = site.contact;
  return (
    <footer className="foot">
      <div className="wrap foot__row">
        <div className="foot__about">
          <p className="brand">
            <span className="brand__mark" aria-hidden="true">
              M
            </span>
            {site.name}
          </p>
          <p>Dựng Mini App bán hàng và đặt lịch mà không cần lập trình.</p>
          {(hotline || zalo || email) && (
            <address>
              {hotline && <a href={`tel:${hotline.replace(/\s/g, '')}`}>Hotline {hotline}</a>}
              {zalo && <a href={`https://zalo.me/${zalo.replace(/\s/g, '')}`}>Zalo {zalo}</a>}
              {email && <a href={`mailto:${email}`}>{email}</a>}
            </address>
          )}
        </div>
        {nav.map(
          (item) =>
            'links' in item && (
              <nav key={item.label} aria-label={`${item.label} (chân trang)`}>
                <p className="foot__name">{item.label}</p>
                {item.label === 'Hỗ trợ' && <Link href="/bang-gia">Bảng giá</Link>}
                {item.links.map((l) => (
                  <a key={l.href} href={l.href}>
                    {l.label}
                  </a>
                ))}
              </nav>
            ),
        )}
      </div>
      <div className="wrap foot__end">
        <span>© 2026 {site.name}</span>
        <a href={portal.login}>Đăng nhập trang quản trị</a>
      </div>
    </footer>
  );
}
