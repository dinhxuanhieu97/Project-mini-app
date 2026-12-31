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
  { href: '/', label: 'customers.overview', icon: 'dashboard', permission: 'overview.read', group: 'shell.admin' },
  { href: '/users', label: 'customers.users', icon: 'people', permission: 'customers.read', group: 'customers.group' },
  { href: '/shops', label: 'customers.shops', icon: 'store', permission: 'customers.read', group: 'customers.group' },
  { href: '/miniapps', label: 'miniapps.title', icon: 'phone', permission: 'customers.read', group: 'customers.group' },
  { href: '/payments/review', label: 'shell.topups', icon: 'wallet', permission: 'money.read', group: 'shell.money' },
  { href: '/invoices', label: 'shell.invoices', icon: 'invoice', permission: 'money.read', group: 'shell.money' },
  { href: '/bank-accounts', label: 'banks.title', icon: 'bank', permission: 'bank.manage', group: 'shell.money' },
  { href: '/sales-settings', label: 'sales.title', icon: 'store', permission: 'settings.manage', group: 'shell.money' },
  { href: '/staff', label: 'shell.staff', icon: 'team', permission: 'staff.manage', group: 'shell.internal' },
  { href: '/audit', label: 'shell.audit', icon: 'history', permission: 'audit.read', group: 'shell.internal' },
] as const;
export const menuFor = (permissions: readonly PlatformPermission[]) => menu.filter((n) => permissions.includes(n.permission));
export function confirmation(level: 1 | 2 | 3, enabled: boolean, kind?: 'issue' | 'note' | 'own') {
  if (level === 2 && kind === 'issue') return ['password'];
  return [...(kind === 'own' ? [] : [kind === 'note' ? 'note' : 'reason']), ...(level >= 2 ? ['password'] : []), ...(level === 3 && enabled ? ['otp'] : [])];
}
