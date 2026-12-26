/** BR-A01. Quyền của đội vận hành độc lập với vai trò trong cửa hàng. */
export const PLATFORM_ROLES = ['SUPER', 'FINANCE', 'SUPPORT', 'VIEWER'] as const;
export type PlatformRole = typeof PLATFORM_ROLES[number];

const common = ['overview.read', 'customers.read', 'plans.read'] as const;
const finance = ['money.read', 'money.settle', 'money.adjust'] as const;
const support = ['customers.support', 'customers.lock', 'plans.grant', 'ops.read', 'data_requests.manage'] as const;
export const PLATFORM_PERMISSIONS = {
  SUPER: [...common, ...finance, ...support, 'customers.reset_2fa', 'plans.manage', 'staff.manage', 'audit.read', 'ops.notice'],
  FINANCE: [...common, ...finance],
  SUPPORT: [...common, ...support],
  VIEWER: [...common, 'ops.read'],
} as const satisfies Record<PlatformRole, readonly string[]>;
export type PlatformPermission = typeof PLATFORM_PERMISSIONS.SUPER[number];
