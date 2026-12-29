import type { ReactNode } from 'react';
import { PublicFrame } from '../../components/layout/PublicFrame';

/** Dùng chung cho các trang mở từ thư: đặt lại mật khẩu, xác minh email, lời mời. */
export default function Layout({ children }: { children: ReactNode }) {
  return <PublicFrame mode="bare">{children}</PublicFrame>;
}
