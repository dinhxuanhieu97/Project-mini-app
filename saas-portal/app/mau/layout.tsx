import '@fontsource/be-vietnam-pro/vietnamese-400.css';
import '@fontsource/be-vietnam-pro/vietnamese-500.css';
import '@fontsource/be-vietnam-pro/vietnamese-600.css';
import '@fontsource/be-vietnam-pro/vietnamese-700.css';
import '@fontsource/be-vietnam-pro/latin-400.css';
import '@fontsource/be-vietnam-pro/latin-500.css';
import '@fontsource/be-vietnam-pro/latin-600.css';
import '@fontsource/be-vietnam-pro/latin-700.css';
import '@saas/blocks/src/blocks.css';
import './gallery.css';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ProductBrand } from '../../components/ui/ProductBrand';

export const metadata: Metadata = { title: 'Kho mẫu · Mini App Portal' };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="g-page">
      <header className="g-top">
        <Link className="g-home" href="/mau">
          <ProductBrand />
        </Link>
        <Link className="btn btn--ghost" href="/login">
          Đăng nhập
        </Link>
        <Link className="btn" href="/login?che-do=dang-ky">
          Tạo cửa hàng
        </Link>
      </header>
      <main className="g-wrap">{children}</main>
    </div>
  );
}
