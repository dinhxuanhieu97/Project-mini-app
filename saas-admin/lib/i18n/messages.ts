import { createTranslator } from 'use-intl/core';
import type { Locale } from './locales';
import { TIME_ZONE } from './format';
import viCommon from '../../messages/vi/common.json';
import viShell from '../../messages/vi/shell.json';
import viAuth from '../../messages/vi/auth.json';
import viErrors from '../../messages/vi/errors.json';
import viBanks from '../../messages/vi/banks.json';
import viTopups from '../../messages/vi/topups.json';
import viInvoices from '../../messages/vi/invoices.json';
import viStaff from '../../messages/vi/staff.json';
import viMiniapps from '../../messages/vi/miniapps.json';
import viCustomers from '../../messages/vi/customers.json';
import viAudit from '../../messages/vi/audit.json';
import viCalendar from '../../messages/vi/calendar.json';
import viAccount from '../../messages/vi/account.json';
import viSales from '../../messages/vi/sales.json';
import enCommon from '../../messages/en/common.json';
import enShell from '../../messages/en/shell.json';
import enAuth from '../../messages/en/auth.json';
import enErrors from '../../messages/en/errors.json';
import enBanks from '../../messages/en/banks.json';
import enTopups from '../../messages/en/topups.json';
import enInvoices from '../../messages/en/invoices.json';
import enStaff from '../../messages/en/staff.json';
import enMiniapps from '../../messages/en/miniapps.json';
import enCustomers from '../../messages/en/customers.json';
import enAudit from '../../messages/en/audit.json';
import enCalendar from '../../messages/en/calendar.json';
import enAccount from '../../messages/en/account.json';
import enSales from '../../messages/en/sales.json';
import zhCommon from '../../messages/zh-CN/common.json';
import zhShell from '../../messages/zh-CN/shell.json';
import zhAuth from '../../messages/zh-CN/auth.json';
import zhErrors from '../../messages/zh-CN/errors.json';
import zhBanks from '../../messages/zh-CN/banks.json';
import zhTopups from '../../messages/zh-CN/topups.json';
import zhInvoices from '../../messages/zh-CN/invoices.json';
import zhStaff from '../../messages/zh-CN/staff.json';
import zhMiniapps from '../../messages/zh-CN/miniapps.json';
import zhCustomers from '../../messages/zh-CN/customers.json';
import zhAudit from '../../messages/zh-CN/audit.json';
import zhCalendar from '../../messages/zh-CN/calendar.json';
import zhAccount from '../../messages/zh-CN/account.json';
import zhSales from '../../messages/zh-CN/sales.json';

const messages = {
  vi: {
    common: viCommon,
    shell: viShell,
    auth: viAuth,
    errors: viErrors,
    banks: viBanks,
    topups: viTopups,
    invoices: viInvoices,
    staff: viStaff,
    audit: viAudit,
    customers: viCustomers,
    miniapps: viMiniapps,
    calendar: viCalendar,
    account: viAccount,
    sales: viSales,
  },
  en: {
    common: enCommon,
    shell: enShell,
    auth: enAuth,
    errors: enErrors,
    banks: enBanks,
    topups: enTopups,
    invoices: enInvoices,
    staff: enStaff,
    audit: enAudit,
    customers: enCustomers,
    miniapps: enMiniapps,
    calendar: enCalendar,
    account: enAccount,
    sales: enSales,
  },
  'zh-CN': {
    common: zhCommon,
    shell: zhShell,
    auth: zhAuth,
    errors: zhErrors,
    banks: zhBanks,
    topups: zhTopups,
    invoices: zhInvoices,
    staff: zhStaff,
    audit: zhAudit,
    customers: zhCustomers,
    miniapps: zhMiniapps,
    calendar: zhCalendar,
    account: zhAccount,
    sales: zhSales,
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
