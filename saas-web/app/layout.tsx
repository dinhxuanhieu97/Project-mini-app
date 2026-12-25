import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import '@saas/ui/src/phone-mockup.css';
import './globals.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { JsonLd } from '../components/JsonLd';
import { site } from '../content/site';

const description = 'Tạo Mini App bán hàng và đặt lịch bằng kéo thả, không cần lập trình. Quản lý đơn, lịch hẹn và tiền chuyển khoản một nơi. Tạo cửa hàng miễn phí.';

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: `Tạo Mini App bán hàng và đặt lịch | ${site.name}`, template: `%s | ${site.name}` },
  description,
  // Mỗi trang tự trỏ về chính nó.
  alternates: { canonical: './' },
  // Không ghi title, description ở đây: Next lấy của từng trang. Ảnh chia sẻ là app/opengraph-image.jpg (1200×630).
  openGraph: { type: 'website', locale: 'vi_VN', siteName: site.name, url: './' },
  twitter: { card: 'summary_large_image' },
  robots: site.indexable ? undefined : { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <JsonLd data={{ '@context': 'https://schema.org', '@graph': [{ '@type': 'Organization', name: site.name, url: site.url }, { '@type': 'WebSite', name: site.name, url: site.url, inLanguage: 'vi' }] }} />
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
