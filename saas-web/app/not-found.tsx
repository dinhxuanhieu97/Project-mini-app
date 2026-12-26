import type { Metadata } from 'next';
import Link from 'next/link';

/** Không kế thừa canonical, og:url của layout (chúng trỏ tới /_not-found). */
export const metadata: Metadata = { title: 'Không tìm thấy trang', alternates: {}, openGraph: null };

export default function NotFound() {
  return (
    <section className="section">
      <div className="wrap narrow">
        <h1>Không tìm thấy trang</h1>
        <p>Đường dẫn này không có hoặc đã đổi.</p>
        <Link className="btn" href="/">
          Về trang chủ
        </Link>
      </div>
    </section>
  );
}
