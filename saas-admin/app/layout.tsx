import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import './globals.css';
import { PortalProvider } from '../components/layout/PortalProvider';
export const dynamic = 'force-dynamic';
export const metadata = {
  title: { default: 'Quản trị nền tảng', template: '%s · Quản trị nền tảng' },
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <PortalProvider value={(process.env.PORTAL_URL ?? 'http://localhost:3200').replace(/\/$/, '') + '/account'}>
          {children}
        </PortalProvider>
      </body>
    </html>
  );
}
