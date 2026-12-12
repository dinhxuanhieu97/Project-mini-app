import Link from 'next/link';
import { nav } from '../content/nav';
import { portal, site } from '../content/site';

export function Footer() {
  const { hotline, zalo, email } = site.contact;
  return (
    <footer className="foot">
      <div className="wrap foot__row">
        <div>
          <p className="foot__name">{site.name}</p>
          <p>Dựng Mini App bán hàng và đặt lịch mà không cần lập trình.</p>
        </div>
        {nav.map(
          (item) =>
            'links' in item && (
              <nav key={item.label} aria-label={item.label}>
                <p className="foot__name">{item.label}</p>
                {item.links.map((l) => (
                  <a key={l.href} href={l.href}>
                    {l.label}
                  </a>
                ))}
              </nav>
            ),
        )}
        <nav aria-label="Hỗ trợ">
          <p className="foot__name">Hỗ trợ</p>
          <Link href="/bang-gia">Bảng giá</Link>
          <Link href="/huong-dan">Hướng dẫn</Link>
          <Link href="/faq">Câu hỏi thường gặp</Link>
          <a href={portal.terms}>Điều khoản dịch vụ</a>
          <a href={portal.privacy}>Chính sách dữ liệu</a>
        </nav>
        {(hotline || zalo || email) && (
          <address>
            {hotline && <a href={`tel:${hotline.replace(/\s/g, '')}`}>Hotline {hotline}</a>}
            {zalo && <a href={`https://zalo.me/${zalo.replace(/\s/g, '')}`}>Zalo {zalo}</a>}
            {email && <a href={`mailto:${email}`}>{email}</a>}
          </address>
        )}
      </div>
    </footer>
  );
}
