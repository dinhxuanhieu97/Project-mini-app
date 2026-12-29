/** Toàn bộ chữ của Portal. Chỉ máy chủ và test nạp file này; trình duyệt nhận đúng một ngôn ngữ qua `I18nProvider`. */
import { createTranslator } from 'use-intl/core';
import enHome from '../../messages/en/home.json';
import enCommon from '../../messages/en/common.json';
import enContent from '../../messages/en/content.json';
import enErrors from '../../messages/en/errors.json';
import enAuth from '../../messages/en/auth.json';
import enMembers from '../../messages/en/members.json';
import enSetup from '../../messages/en/setup.json';
import enOverview from '../../messages/en/overview.json';
import enOrders from '../../messages/en/orders.json';
import enBookings from '../../messages/en/bookings.json';
import enCustomers from '../../messages/en/customers.json';
import enPayments from '../../messages/en/payments.json';
import enAlerts from '../../messages/en/alerts.json';
import enProfile from '../../messages/en/profile.json';
import enWallet from '../../messages/en/wallet.json';
import enEntitlements from '../../messages/en/entitlements.json';
import enFeedback from '../../messages/en/feedback.json';
import enDossiers from '../../messages/en/dossiers.json';
import enVouchers from '../../messages/en/vouchers.json';
import enSoon from '../../messages/en/soon.json';
import enShell from '../../messages/en/shell.json';
import enBuilder from '../../messages/en/builder.json';
import enTemplates from '../../messages/en/templates.json';
import viHome from '../../messages/vi/home.json';
import viCommon from '../../messages/vi/common.json';
import viContent from '../../messages/vi/content.json';
import viErrors from '../../messages/vi/errors.json';
import viAuth from '../../messages/vi/auth.json';
import viMembers from '../../messages/vi/members.json';
import viSetup from '../../messages/vi/setup.json';
import viOverview from '../../messages/vi/overview.json';
import viOrders from '../../messages/vi/orders.json';
import viBookings from '../../messages/vi/bookings.json';
import viCustomers from '../../messages/vi/customers.json';
import viPayments from '../../messages/vi/payments.json';
import viAlerts from '../../messages/vi/alerts.json';
import viProfile from '../../messages/vi/profile.json';
import viWallet from '../../messages/vi/wallet.json';
import viEntitlements from '../../messages/vi/entitlements.json';
import viFeedback from '../../messages/vi/feedback.json';
import viDossiers from '../../messages/vi/dossiers.json';
import viVouchers from '../../messages/vi/vouchers.json';
import viSoon from '../../messages/vi/soon.json';
import viShell from '../../messages/vi/shell.json';
import viBuilder from '../../messages/vi/builder.json';
import viTemplates from '../../messages/vi/templates.json';
import zhHome from '../../messages/zh-CN/home.json';
import zhCommon from '../../messages/zh-CN/common.json';
import zhContent from '../../messages/zh-CN/content.json';
import zhErrors from '../../messages/zh-CN/errors.json';
import zhAuth from '../../messages/zh-CN/auth.json';
import zhMembers from '../../messages/zh-CN/members.json';
import zhSetup from '../../messages/zh-CN/setup.json';
import zhOverview from '../../messages/zh-CN/overview.json';
import zhOrders from '../../messages/zh-CN/orders.json';
import zhBookings from '../../messages/zh-CN/bookings.json';
import zhCustomers from '../../messages/zh-CN/customers.json';
import zhPayments from '../../messages/zh-CN/payments.json';
import zhAlerts from '../../messages/zh-CN/alerts.json';
import zhProfile from '../../messages/zh-CN/profile.json';
import zhWallet from '../../messages/zh-CN/wallet.json';
import zhEntitlements from '../../messages/zh-CN/entitlements.json';
import zhFeedback from '../../messages/zh-CN/feedback.json';
import zhDossiers from '../../messages/zh-CN/dossiers.json';
import zhVouchers from '../../messages/zh-CN/vouchers.json';
import zhSoon from '../../messages/zh-CN/soon.json';
import zhShell from '../../messages/zh-CN/shell.json';
import zhBuilder from '../../messages/zh-CN/builder.json';
import zhTemplates from '../../messages/zh-CN/templates.json';
import { TIME_ZONE } from './format';
import type { Locale } from './locales';

const vi = { common: viCommon, shell: viShell, errors: viErrors, content: viContent, auth: viAuth, members: viMembers, setup: viSetup, overview: viOverview, orders: viOrders, bookings: viBookings, customers: viCustomers, payments: viPayments, alerts: viAlerts, profile: viProfile, wallet: viWallet, entitlements: viEntitlements, feedback: viFeedback, dossiers: viDossiers, vouchers: viVouchers, soon: viSoon, builder: viBuilder, templates: viTemplates, home: viHome };
export type Messages = typeof vi;
export type Namespace = keyof Messages;

declare module 'use-intl' {
  interface AppConfig {
    Messages: Messages;
    Locale: Locale;
  }
}

/** Bản dịch thô từng ngôn ngữ, có thể còn thiếu khóa khi ngôn ngữ chưa mở. */
export const RAW: Record<Locale, object> = {
  vi,
  en: { common: enCommon, shell: enShell, errors: enErrors, content: enContent, auth: enAuth, members: enMembers, setup: enSetup, overview: enOverview, orders: enOrders, bookings: enBookings, customers: enCustomers, payments: enPayments, alerts: enAlerts, profile: enProfile, wallet: enWallet, entitlements: enEntitlements, feedback: enFeedback, dossiers: enDossiers, vouchers: enVouchers, soon: enSoon, builder: enBuilder, templates: enTemplates, home: enHome },
  'zh-CN': { common: zhCommon, shell: zhShell, errors: zhErrors, content: zhContent, auth: zhAuth, members: zhMembers, setup: zhSetup, overview: zhOverview, orders: zhOrders, bookings: zhBookings, customers: zhCustomers, payments: zhPayments, alerts: zhAlerts, profile: zhProfile, wallet: zhWallet, entitlements: zhEntitlements, feedback: zhFeedback, dossiers: zhDossiers, vouchers: zhVouchers, soon: zhSoon, builder: zhBuilder, templates: zhTemplates, home: zhHome },
};

type Tree = { [key: string]: string | Tree };

function fill(base: Tree, over: Tree): Tree {
  return Object.fromEntries(
    Object.entries(base).map(([k, v]) => {
      const o = over[k];
      if (typeof v === 'string') return [k, typeof o === 'string' && o ? o : v];
      return [k, fill(v, typeof o === 'object' ? o : {})];
    }),
  );
}

const FULL = Object.fromEntries(Object.entries(RAW).map(([l, m]) => [l, fill(vi, m as Tree)])) as Record<Locale, Messages>;

/** Chữ của một ngôn ngữ; khóa chưa dịch thì dùng câu tiếng Việt, không để lộ tên khóa. */
export const messagesOf = (locale: Locale): Messages => FULL[locale];

/** Bộ dịch ngoài React: server component, BFF, test. */
export const translator = <N extends Namespace>(locale: Locale, namespace: N) =>
  createTranslator<Messages, N>({ locale, messages: messagesOf(locale), namespace, timeZone: TIME_ZONE } as never);

/** Kiểu của `t` khi truyền vào hàm thuần. */
export type T<N extends Namespace> = ReturnType<typeof translator<N>>;
