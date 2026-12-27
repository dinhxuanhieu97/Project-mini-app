import type { PlatformPermission, PlatformRole } from '@saas/schema';
export type Me = {
  id: string;
  email: string;
  name: string;
  role: PlatformRole;
  twoFactorEnabled: boolean;
  permissions: PlatformPermission[];
  expiresAt: string;
  absoluteExpiresAt: string;
};
export const roles = { SUPER: 'Quản trị cao nhất', ADMIN: 'Quản trị viên' };
export const menu = [
  { href: '/payments/review', label: 'Khoản nạp', icon: 'wallet', permission: 'money.read', group: 'Tiền' },
  { href: '/invoices', label: 'Hóa đơn', icon: 'invoice', permission: 'money.read', group: 'Tiền' },
  { href: '/staff', label: 'Đội ngũ', icon: 'team', permission: 'staff.manage', group: 'Nội bộ' },
  { href: '/audit', label: 'Nhật ký', icon: 'history', permission: 'audit.read', group: 'Nội bộ' },
] as const;
export const menuFor = (permissions: readonly PlatformPermission[]) => menu.filter((n) => permissions.includes(n.permission));
export function confirmation(level: 1 | 2 | 3, enabled: boolean, kind?: 'issue' | 'note') {
  if (level === 2 && kind === 'issue') return ['password'];
  return [kind === 'note' ? 'note' : 'reason', ...(level >= 2 ? ['password'] : []), ...(level === 3 && enabled ? ['otp'] : [])];
}
export const time = (s: string) =>
  new Date(s).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    minute: '2-digit',
    hour: '2-digit',
  });
export const number = (n: number) => n.toLocaleString('vi-VN');
export const vnd = (n: number) => number(n) + 'đ';
