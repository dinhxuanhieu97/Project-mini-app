'use client';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { ProductBrand } from '../../../components/ui/ProductBrand';
import { Shell } from '../../../components/layout/Shell';
import { GalleryNav } from './GalleryNav';

/**
 * Khung của Kho mẫu. Đã đăng nhập: nằm trong khung quản trị (thanh bên, đầu trang) như các trang còn lại.
 * Khách chưa đăng nhập: giữ trang công khai với đầu trang riêng.
 * Cookie phiên chỉ gửi cho /api nên phải hỏi từ trình duyệt, không dùng api(): khách vẫn phải ở lại Kho mẫu.
 */
export function GalleryFrame({ children }: { children: ReactNode }) {
  /** undefined = đang hỏi. */
  const [signedIn, setSignedIn] = useState<boolean>();
  useEffect(() => {
    fetch('/api/proxy/auth/me')
      .then((r) => setSignedIn(r.ok))
      .catch(() => setSignedIn(false));
  }, []);

  if (signedIn === undefined) return <div className="g-page"><div className="g-wrap"><div className="g-skel" style={{ height: 420 }} aria-label="Đang tải" /></div></div>;
  if (signedIn) {
    return (
      <Shell>
        <div className="g-page g-page--shell">
          <div className="g-wrap">{children}</div>
        </div>
      </Shell>
    );
  }
  return (
    <div className="g-page">
      <header className="g-top">
        <Link className="g-home" href="/mau">
          <ProductBrand />
        </Link>
        <GalleryNav />
      </header>
      <main className="g-wrap">{children}</main>
    </div>
  );
}
