import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import './globals.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { site } from '../content/site';

export const metadata: Metadata = {
  title: { default: `${site.name}: Mini App bán hàng và đặt lịch`, template: `%s | ${site.name}` },
  description: 'Dựng Mini App bán hàng và đặt lịch bằng kéo thả, quản lý đơn và lịch hẹn trên một trang quản trị.',
  robots: site.indexable ? undefined : { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <a className="skip" href="#noi-dung">
          Bỏ qua menu
        </a>
        <Header />
        <main id="noi-dung">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
