import './globals.css';
import '@saas/ui/src/hover-action-card.css';
import '@saas/ui/src/phone-mockup.css';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Mini App Portal' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // CSP có nonce mới mỗi lần tải (middleware.ts): mọi trang phải dựng lúc có request, không dựng sẵn lúc build.
  await headers();
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
