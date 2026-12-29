'use client';
import { retryImages } from '@saas/blocks';
import { useEffect, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { Shell } from '../../../components/layout/Shell';
import { useSignedIn } from './useSignedIn';

/**
 * Khung của Kho mẫu. Đã đăng nhập: nằm trong khung quản trị (thanh bên, đầu trang) như các trang còn lại.
 * Khách chưa đăng nhập: `guest`, trang công khai có header và footer chung (S573).
 * Hỏi phiên qua `useSignedIn` (xem `lib/signed-in.ts`): khách vẫn phải ở lại Kho mẫu.
 * `hint`: máy có dấu đăng nhập. Không có dấu thì hiện trang khách ngay, khỏi chờ hỏi phiên.
 */
export function GalleryFrame({ children, guest, hint }: { children: ReactNode; guest: ReactNode; hint: boolean }) {
  const t = useTranslations('templates');
  /** undefined = đang hỏi. */
  const signedIn = useSignedIn();
  useEffect(() => retryImages(document), []);

  if (signedIn) {
    return (
      <Shell>
        <div className="g-page g-page--shell">
          <div className="g-wrap">{children}</div>
        </div>
      </Shell>
    );
  }
  if (signedIn === undefined && hint) return <div className="g-page"><div className="g-wrap"><div className="g-skel" style={{ height: 420 }} aria-label={t('loading')} /></div></div>;
  return guest;
}
