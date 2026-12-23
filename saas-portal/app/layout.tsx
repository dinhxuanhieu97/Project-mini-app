import './globals.css';
import '@saas/ui/src/hover-action-card.css';
import '@saas/ui/src/phone-mockup.css';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { baseMessages } from '../lib/i18n/page-messages';
import { I18nProvider } from '../lib/i18n/provider';
import { getLocale, serverLocales } from '../lib/i18n/server';

export const metadata: Metadata = { title: 'Mini App Portal' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // CSP có nonce mới mỗi lần tải (middleware.ts): mọi trang phải dựng lúc có request, không dựng sẵn lúc build.
  await headers();
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body>
        <I18nProvider locale={locale} messages={baseMessages(locale)} open={serverLocales()}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
