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
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { GalleryFrame } from '../../features/templates/components/GalleryFrame';
import { translator } from '../../lib/i18n/messages';
import { templateMessages } from '../../lib/i18n/page-messages';
import { PageMessages } from '../../lib/i18n/provider';
import { getLocale } from '../../lib/i18n/server';
import { siteUrl } from '../../lib/site-url';

export async function generateMetadata(): Promise<Metadata> {
  return { title: translator(await getLocale(), 'templates')('pageTitle') };
}

export default async function Layout({ children }: { children: ReactNode }) {
  // Đọc địa chỉ trang giới thiệu lúc chạy (biến môi trường của container), không đóng cứng lúc build.
  await connection();
  return (
    <PageMessages messages={templateMessages(await getLocale())}>
      <GalleryFrame homeUrl={siteUrl() ?? '/kho-mau'}>{children}</GalleryFrame>
    </PageMessages>
  );
}
