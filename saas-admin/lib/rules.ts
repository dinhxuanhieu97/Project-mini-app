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
export const menu = [
  { href: '/payments/review', label: 'shell.topups', icon: 'wallet', permission: 'money.read', group: 'shell.money' },
  { href: '/invoices', label: 'shell.invoices', icon: 'invoice', permission: 'money.read', group: 'shell.money' },
  { href: '/staff', label: 'shell.staff', icon: 'team', permission: 'staff.manage', group: 'shell.internal' },
  { href: '/audit', label: 'shell.audit', icon: 'history', permission: 'audit.read', group: 'shell.internal' },
] as const;
export const menuFor = (permissions: readonly PlatformPermission[]) => menu.filter((n) => permissions.includes(n.permission));
export function confirmation(level: 1 | 2 | 3, enabled: boolean, kind?: 'issue' | 'note' | 'own') {
  if (level === 2 && kind === 'issue') return ['password'];
  return [...(kind === 'own' ? [] : [kind === 'note' ? 'note' : 'reason']), ...(level >= 2 ? ['password'] : []), ...(level === 3 && enabled ? ['otp'] : [])];
}
