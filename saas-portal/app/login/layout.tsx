import type { ReactNode } from 'react';
import { PublicFrame } from '../../components/layout/PublicFrame';

/** Dùng chung cho đăng nhập và quên mật khẩu. */
export default function Layout({ children }: { children: ReactNode }) {
  return <PublicFrame mode="account">{children}</PublicFrame>;
}
