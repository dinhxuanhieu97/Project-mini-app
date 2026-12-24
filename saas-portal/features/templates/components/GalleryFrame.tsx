'use client';
import { retryImages } from '@saas/blocks';
import Link from 'next/link';
import { useEffect, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { ProductBrand } from '../../../components/ui/ProductBrand';
import { Shell } from '../../../components/layout/Shell';
import { GalleryNav } from './GalleryNav';
import { useSignedIn } from './useSignedIn';

/**
 * Khung của Kho mẫu. Đã đăng nhập: nằm trong khung quản trị (thanh bên, đầu trang) như các trang còn lại.
 * Khách chưa đăng nhập: giữ trang công khai với đầu trang riêng.
 * Hỏi phiên qua `useSignedIn` (xem `lib/signed-in.ts`): khách vẫn phải ở lại Kho mẫu.
 */
/** `homeUrl`: logo ở đầu trang công khai về trang giới thiệu (S330); chưa cấu hình thì về `/kho-mau`. */
export function GalleryFrame({ children, homeUrl }: { children: ReactNode; homeUrl: string }) {
  const t = useTranslations('templates');
  /** undefined = đang hỏi. */
  const signedIn = useSignedIn();
  useEffect(() => retryImages(document), []);

  if (signedIn === undefined) return <div className="g-page"><div className="g-wrap"><div className="g-skel" style={{ height: 420 }} aria-label={t('loading')} /></div></div>;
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
        {homeUrl.startsWith('/') ? (
          <Link className="g-home" href={homeUrl}>
            <ProductBrand />
          </Link>
        ) : (
          <a className="g-home" href={homeUrl} aria-label={t('home')}>
            <ProductBrand />
          </a>
        )}
        <GalleryNav signedIn={signedIn} />
      </header>
      <main className="g-wrap">{children}</main>
    </div>
  );
}
