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
import { siteUrl } from '../../lib/site-url';

export const metadata: Metadata = { title: 'Kho mẫu · Mini App Portal' };

export default async function Layout({ children }: { children: ReactNode }) {
  // Đọc địa chỉ trang giới thiệu lúc chạy (biến môi trường của container), không đóng cứng lúc build.
  await connection();
  return <GalleryFrame homeUrl={siteUrl() ?? '/kho-mau'}>{children}</GalleryFrame>;
}
