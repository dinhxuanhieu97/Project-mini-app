import Link from 'next/link';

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
