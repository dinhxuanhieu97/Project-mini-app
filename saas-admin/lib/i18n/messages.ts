import { createTranslator } from 'use-intl/core';
import type { Locale } from './locales';
import { TIME_ZONE } from './format';
import viCommon from '../../messages/vi/common.json';
import viShell from '../../messages/vi/shell.json';
import viAuth from '../../messages/vi/auth.json';
import viErrors from '../../messages/vi/errors.json';
import viTopups from '../../messages/vi/topups.json';
import viInvoices from '../../messages/vi/invoices.json';
import viStaff from '../../messages/vi/staff.json';
import viCustomers from '../../messages/vi/customers.json';
import viAudit from '../../messages/vi/audit.json';
import enCommon from '../../messages/en/common.json';
import enShell from '../../messages/en/shell.json';
import enAuth from '../../messages/en/auth.json';
import enErrors from '../../messages/en/errors.json';
import enTopups from '../../messages/en/topups.json';
import enInvoices from '../../messages/en/invoices.json';
import enStaff from '../../messages/en/staff.json';
import enCustomers from '../../messages/en/customers.json';
import enAudit from '../../messages/en/audit.json';
import zhCommon from '../../messages/zh-CN/common.json';
import zhShell from '../../messages/zh-CN/shell.json';
import zhAuth from '../../messages/zh-CN/auth.json';
import zhErrors from '../../messages/zh-CN/errors.json';
import zhTopups from '../../messages/zh-CN/topups.json';
import zhInvoices from '../../messages/zh-CN/invoices.json';
import zhStaff from '../../messages/zh-CN/staff.json';
import zhCustomers from '../../messages/zh-CN/customers.json';
import zhAudit from '../../messages/zh-CN/audit.json';

const messages = {
  vi: {
    common: viCommon,
    shell: viShell,
    auth: viAuth,
    errors: viErrors,
    topups: viTopups,
    invoices: viInvoices,
    staff: viStaff,
    audit: viAudit,
    customers: viCustomers,
  },
  en: {
    common: enCommon,
    shell: enShell,
    auth: enAuth,
    errors: enErrors,
    topups: enTopups,
    invoices: enInvoices,
    staff: enStaff,
    audit: enAudit,
    customers: enCustomers,
  },
  'zh-CN': {
    common: zhCommon,
    shell: zhShell,
    auth: zhAuth,
    errors: zhErrors,
    topups: zhTopups,
    invoices: zhInvoices,
    staff: zhStaff,
    audit: zhAudit,
    customers: zhCustomers,
  },
};
export type Messages = typeof messages.vi;

declare module 'use-intl' {
  interface AppConfig {
    Locale: Locale;
    Messages: Messages;
  }
}

export const messagesOf = (locale: Locale): Messages => messages[locale];
export const translator = (locale: Locale) => createTranslator({ locale, messages: messagesOf(locale), timeZone: TIME_ZONE });
export type Translate = ReturnType<typeof translator>;
