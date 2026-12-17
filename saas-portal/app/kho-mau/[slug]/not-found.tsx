import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="g-empty">
      <span>Không tìm thấy mẫu này.</span>
      <Link className="btn btn--ghost" href="/kho-mau">
        Xem tất cả mẫu
      </Link>
    </div>
  );
}
