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
import type { ReactNode } from 'react';
import { GalleryFrame } from '../../features/templates/components/GalleryFrame';

export const metadata: Metadata = { title: 'Kho mẫu · Mini App Portal' };

export default function Layout({ children }: { children: ReactNode }) {
  return <GalleryFrame>{children}</GalleryFrame>;
}
