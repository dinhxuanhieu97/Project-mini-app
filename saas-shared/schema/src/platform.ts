/** BR-A01. Quyền của đội vận hành độc lập với vai trò trong cửa hàng. */
export const PLATFORM_ROLES = ['SUPER', 'ADMIN'] as const;
export type PlatformRole = typeof PLATFORM_ROLES[number];

const admin = [
  'overview.read', 'customers.read', 'plans.read', 'ops.read',
  'money.read', 'money.settle', 'money.adjust',
  'customers.support', 'customers.lock', 'customers.reset_2fa', 'customers.delete', 'plans.grant', 'data_requests.manage',
] as const;
export const PLATFORM_PERMISSIONS = {
  SUPER: [...admin, 'bank.manage', 'plans.manage', 'staff.manage', 'audit.read', 'ops.notice'],
  ADMIN: admin,
} as const satisfies Record<PlatformRole, readonly string[]>;
export type PlatformPermission = typeof PLATFORM_PERMISSIONS.SUPER[number];
