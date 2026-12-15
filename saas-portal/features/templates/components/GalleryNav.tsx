'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

/** Nút ở đầu Kho mẫu. Cookie phiên chỉ gửi cho /api nên phải hỏi từ trình duyệt. */
export function GalleryNav() {
  /** undefined = đang hỏi: chưa hiện nút để khỏi nhấp nháy. */
  const [signedIn, setSignedIn] = useState<boolean>();

  useEffect(() => {
    // Không dùng api(): khách chưa đăng nhập vẫn phải ở lại Kho mẫu.
    fetch('/api/proxy/auth/me')
      .then((r) => setSignedIn(r.ok))
      .catch(() => setSignedIn(false));
  }, []);

  if (signedIn === undefined) return null;
  if (signedIn) {
    return (
      <Link className="btn" href="/">
        Về cửa hàng của tôi
      </Link>
    );
  }
  return (
    <>
      <Link className="btn btn--ghost" href="/login">
        Đăng nhập
      </Link>
      <Link className="btn" href="/login?che-do=dang-ky">
        Tạo cửa hàng
      </Link>
    </>
  );
}
