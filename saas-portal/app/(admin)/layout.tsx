import type { ReactNode } from 'react';
import { Shell } from '../../components/layout/Shell';

/**
 * Khung trang chung của khu vực quản trị (S128): Shell dựng một lần và giữ nguyên khi chuyển trang,
 * nên không tải lại tài khoản, không nháy "Đang tải…" và không mất menu khi API lỗi giữa chừng.
 * Route group `(admin)` không vào URL. Trang công khai và đăng nhập nằm ngoài nhóm này.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <Shell>{children}</Shell>;
}
