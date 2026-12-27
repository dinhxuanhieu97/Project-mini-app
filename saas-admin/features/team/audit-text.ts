import type { Translate } from '../../lib/i18n/messages';
export const actions = {
  'auth.login': 'common.login',
  'auth.logout': 'common.logout',
  'staff.add': 'staff.add',
  'staff.change': 'audit.change',
  'staff.remove': 'staff.removeAdmin',
  'security.require_2fa': 'audit.security',
  'invoice.issue': 'invoices.issue',
  'invoice.revise': 'audit.revise',
  'topup.assign': 'audit.assign',
  'topup.close': 'audit.close',
} as const;
const labels = {
  SUPER: 'common.SUPER',
  ADMIN: 'common.ADMIN',
  CLI: 'audit.CLI',
  role: 'common.role',
  require2fa: 'audit.require2fa',
  resolution: 'audit.resolution',
  merchantId: 'audit.merchantId',
  credits: 'audit.credits',
  status: 'common.status',
  no: 'audit.no',
  series: 'audit.series',
  issuedOn: 'common.issuedOn',
  action: 'common.action',
  ASSIGNED: 'audit.ASSIGNED',
  REFUNDED: 'audit.REFUNDED',
  IGNORED: 'audit.IGNORED',
  REPLACED: 'audit.REPLACED',
  CORRECTED: 'audit.CORRECTED',
  PENDING: 'audit.PENDING',
  true: 'audit.true',
  false: 'audit.false',
} as const;

function display(t: Translate, map: Record<string, Parameters<Translate>[0]>, code: string) {
  return Object.hasOwn(map, code) ? t(map[code]!) : code;
}
export const actionName = (t: Translate, code: string) => display(t, actions, code);
export const labelName = (t: Translate, code: string) => display(t, labels, code);
export function auditValue(t: Translate, key: string, value: string | number | boolean | null) {
  if (value == null) return '—';
  // Ký hiệu hóa đơn, mã và dữ liệu khác có thể vô tình trùng một khóa.
  return ['role', 'require2fa', 'resolution', 'action', 'status'].includes(key) ? labelName(t, String(value)) : String(value);
}
