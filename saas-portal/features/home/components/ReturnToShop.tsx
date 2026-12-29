'use client';
import { useEffect } from 'react';
import { SIGNED_COOKIE } from '../../../lib/guest-home';
import { fetchSignedIn } from '../../templates/lib/signed-in';

/** Đăng nhập từ trước khi có dấu `portal.signed` (S571): trang chủ khách hỏi phiên một lần, có thì ghi dấu rồi vào Tổng quan. */
export function ReturnToShop() {
  useEffect(() => {
    void fetchSignedIn().then((yes) => {
      if (!yes) return;
      document.cookie = `${SIGNED_COOKIE}=1; Path=/; SameSite=Lax${window.location.protocol === 'https:' ? '; Secure' : ''}`;
      // Trình duyệt không nhận cookie thì thôi, tránh tải lại vòng tròn.
      if (document.cookie.includes(`${SIGNED_COOKIE}=1`)) window.location.replace('/');
    });
  }, []);
  return null;
}
