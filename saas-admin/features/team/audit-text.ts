import { FEATURES, type FeatureKey } from '@saas/schema';
import type { Translate } from '../../lib/i18n/messages';
export const actions = {
  'sales.support': 'audit.salesSupport',
  'sales.features': 'audit.salesFeatures',
  'sales.addons': 'audit.salesAddons',
  'sales.free-plan': 'audit.salesFreePlan',
  'credit.adjust': 'customers.wallet.adjust',
  'credit.limits': 'customers.wallet.edit',
  'bank.add': 'banks.add',
  'bank.edit': 'banks.edit',
  'bank.disable': 'banks.disable',
  'miniapp.support': 'miniapps.audit',
  'feature.set': 'customers.features.audit',
  'user.delete': 'customers.delete',
  'user.lock': 'customers.lock',
  'user.unlock': 'customers.unlock',
  'user.reset_2fa': 'customers.reset',
  'user.revoke_sessions': 'customers.revoke',
  'user.resend_verification': 'customers.verify',
  'user.send_password_reset': 'customers.send',
  'user.note': 'customers.noteAdded',
  'user.rename': 'customers.renamedAction',
  'user.request_email': 'customers.emailRequested',
  'user.resend_email': 'customers.emailResent',
  'user.cancel_email': 'customers.emailCanceled',
  'shop.suspend': 'customers.suspend',
  'shop.resume': 'customers.resume',
  'auth.login': 'common.login',
  'auth.logout': 'common.logout',
  'account.name': 'audit.ownName',
  'account.password': 'audit.ownPassword',
  'account.session': 'audit.ownSession',
  'account.sessions': 'audit.ownSessions',
  'account.2fa_on': 'audit.own2faOn',
  'account.2fa_off': 'audit.own2faOff',
  'account.recovery_codes': 'audit.ownCodes',
  'staff.add': 'staff.add',
  'staff.change': 'audit.change',
  'staff.remove': 'staff.removeAdmin',
  'security.require_2fa': 'audit.security',
  'invoice.issue': 'invoices.issue',
  'invoice.revise': 'audit.revise',
  'topup.assign': 'audit.assign',
  'topup.close': 'audit.close',
} as const;
const salesTargets = {
  'sales.support': 'sales.support.title',
  'sales.features': 'sales.features.title',
  'sales.addons': 'sales.addons.title',
  'sales.free-plan': 'sales.freePlan.title',
} as const;
export function targetName(t: Translate, action: string, label: string) {
  return Object.hasOwn(salesTargets, action) ? display(t, salesTargets, action) : label;
}

const labels = {
  balance: 'customers.balance', delta: 'customers.wallet.delta', note: 'customers.wallet.note',
  once: 'customers.wallet.once', day: 'customers.wallet.day', category: 'customers.wallet.category',
  COMPENSATION: 'customers.wallet.COMPENSATION', PROMOTION: 'customers.wallet.PROMOTION',
  CORRECTION: 'customers.wallet.CORRECTION', OTHER: 'customers.wallet.OTHER',
  bank_code: 'banks.bank', account_number: 'banks.number', account_name: 'banks.name', va_number: 'banks.va',
  disabled_at: 'banks.disabledAt', created_at: 'banks.createdAt',
  assignee: 'miniapps.assignee', new: 'miniapps.new', need_help: 'miniapps.need_help', helping: 'miniapps.helping', ok: 'miniapps.ok',
  feature: 'customers.features.title', enabled: 'customers.features.enabled', expiresAt: 'customers.features.expiresAt',
  disabled: 'customers.locked', name: 'customers.fullName', email: 'customers.email', pendingEmail: 'customers.newEmail', sessions: 'customers.sessions', twoFactor: 'customers.twoFactor',
  active: 'customers.active', suspended: 'customers.suspended',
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
  if (key === 'feature' && typeof value === 'string' && Object.hasOwn(FEATURES, value))
    return t(`customers.features.${value as FeatureKey}`);
  if (key === 'enabled' && value === null) return t('customers.features.clear');
  if (value == null) return '—';
  // Ký hiệu hóa đơn, mã và dữ liệu khác có thể vô tình trùng một khóa.
  return ['category', 'enabled', 'disabled', 'twoFactor', 'role', 'require2fa', 'resolution', 'action', 'status'].includes(key) ? labelName(t, String(value)) : String(value);
}
