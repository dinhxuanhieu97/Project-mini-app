'use client';

import Link from 'next/link';

/** Nút ở đầu Kho mẫu. `GalleryFrame` đã hỏi phiên một lần (`useSignedIn`) nên truyền kết quả xuống, không hỏi lại (S288). */
export function GalleryNav({ signedIn }: { signedIn: boolean }) {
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
