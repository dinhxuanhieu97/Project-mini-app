import { cookies } from 'next/headers';
import { LOCALE_COOKIE, pickLocale } from './locales';
import { translator } from './messages';

export const getLocale = async () => pickLocale((await cookies()).get(LOCALE_COOKIE)?.value);
export async function pageTitle(key: 'banks.title' | 'sales.title' | 'miniapps.title' | 'customers.overview' | 'customers.users' | 'customers.shops' | 'common.login' | 'shell.topups' | 'shell.invoices' | 'shell.staff' | 'shell.audit' | 'shell.profile') {
  return { title: translator(await getLocale())(key) };
}
