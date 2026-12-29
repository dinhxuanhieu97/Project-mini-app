import type { ReactNode } from 'react';
import { SiteShell } from '../../components/SiteShell';
import { siteMetadata } from '../../content/metadata';

export const metadata = siteMetadata('vi');

export default function RootLayout({ children }: { children: ReactNode }) {
  return <SiteShell locale="vi">{children}</SiteShell>;
}
