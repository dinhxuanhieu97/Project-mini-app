/** BR-A01. Quyền của đội vận hành độc lập với vai trò trong cửa hàng. */
export const PLATFORM_ROLES = ['SUPER', 'ADMIN'] as const;
export type PlatformRole = typeof PLATFORM_ROLES[number];

const admin = [
  'overview.read', 'customers.read', 'plans.read', 'ops.read',
  'money.read', 'money.settle', 'money.adjust',
  'customers.support', 'customers.lock', 'customers.reset_2fa', 'customers.delete', 'plans.grant', 'data_requests.manage',
] as const;
export const PLATFORM_PERMISSIONS = {
  SUPER: [...admin, 'money.limits', 'settings.manage', 'bank.manage', 'plans.manage', 'staff.manage', 'audit.read', 'ops.notice'],
  ADMIN: admin,
} as const satisfies Record<PlatformRole, readonly string[]>;
export type PlatformPermission = typeof PLATFORM_PERMISSIONS.SUPER[number];

export interface SalesSettings {
  version: number;
  support: { hotline: string; zalo: string; email: string };
  discount24: number;
  features: { key: string; priceCredit: number; visible: boolean }[];
  addons: { key: string; priceCredit: number; months: number; active: boolean }[];
  freePlan: { products: number; branches: number; storageMb: number; each: number };
}

export interface SalesInfo {
  support: SalesSettings['support'];
  discount24: number;
  features: Record<string, { priceCredit: number; months: number }>;
}
