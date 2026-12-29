import Link from 'next/link';
import { SiteBody } from '../components/SiteShell';
import { siteMetadata } from '../content/metadata';

export const metadata = siteMetadata('vi');

export default function GlobalNotFound() {
  return (
    <html lang="vi">
      <SiteBody locale="vi">
        <section className="section">
          <div className="wrap narrow">
            <h1>Không tìm thấy trang</h1>
            <p>Đường dẫn này không có hoặc đã đổi.</p>
            <Link className="btn" href="/">
              Về trang chủ
            </Link>
          </div>
        </section>
      </SiteBody>
    </html>
  );
}
