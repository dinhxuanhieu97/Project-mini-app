/** Chữ và bộ lọc của trang Khách hàng. Mã thuần, có test. */
import {
  CUSTOMER_LAPSED_DAYS, CUSTOMER_NEW_DAYS, CUSTOMER_REGULAR_VISITS, CUSTOMER_SORTS, CUSTOMER_TABS, MAX_CUSTOMER_TAGS, MAX_CUSTOMER_TAG_LENGTH, PAGE_SIZES,
  vnDate, type CustomerRevenueMonth, type CustomerSort, type CustomerSummary, type CustomerTab, type SortDir,
} from '@saas/schema';
import type { Format } from '../../../lib/i18n/format';
import type { T } from '../../../lib/i18n/messages';
import { pagingParams, readPaging } from '../../../lib/pagination';

type CT = T<'customers'>;

export const tabLabel = (tab: CustomerTab, t: CT) => t(`tab.${tab}`);

/** Nói rõ mỗi nhóm gồm những ai, hiện ngay trong ô số liệu. */
export function tabHelp(tab: CustomerTab, t: CT) {
  if (tab === 'all') return t('tabHelp.all');
  if (tab === 'regular') return t('tabHelp.regular', { n: CUSTOMER_REGULAR_VISITS });
  return t(`tabHelp.${tab}`, { days: tab === 'new' ? CUSTOMER_NEW_DAYS : CUSTOMER_LAPSED_DAYS });
}

/** "77%" của tất cả; chưa tới 1% thì nói rõ thay vì ghi 0%. */
export function shareText(part: number, total: number, t: CT): string {
  if (!total || !part) return '';
  const p = Math.round((part / total) * 100);
  return p < 1 ? t('underOne') : `${p}%`;
}

export const SORT_OPTIONS = [
  ['recent.desc', 'recentDesc'],
  ['recent.asc', 'recentAsc'],
  ['spent.desc', 'spentDesc'],
  ['spent.asc', 'spentAsc'],
  ['visits.desc', 'visitsDesc'],
  ['visits.asc', 'visitsAsc'],
] as const;

export const sortOptions = (t: CT) => SORT_OPTIONS.map(([value, key]) => ({ value, label: t(`sort.${key}`) }));

/** Bấm tiêu đề cột: cột mới bắt đầu từ lớn tới nhỏ, bấm lại thì đảo chiều. */
export const nextSort = (now: Pick<CustomerFilter, 'sort' | 'dir'>, sort: CustomerSort): Pick<CustomerFilter, 'sort' | 'dir'> => ({ sort, dir: now.sort === sort && now.dir === 'desc' ? 'asc' : 'desc' });

/** Số tiền ngắn cho đầu cột biểu đồ: 950k, 1,2 tr, 3,4 tỷ; tiếng Trung theo vạn và ức. */
export function shortVnd(n: number, t: CT, f: Format): string {
  const cut = (v: number) => f.number(v, { maximumFractionDigits: v < 10 ? 1 : 0 });
  const { large, medium, small } = f.moneySteps;
  // Trừ nửa bậc dưới: số sắp làm tròn thành "1.000 tr" thì viết luôn "1 tỷ".
  if (n >= large - medium / 2) return t('short.large', { n: cut(n / large) });
  if (n >= medium - (small ?? 0) / 2) return t('short.medium', { n: cut(n / medium) });
  return small && n >= small ? `${cut(n / small)}k` : f.vnd(n);
}

export const monthLabel = (month: string, t: CT, f: Format) => t('month.short', { month: f.monthShort(month) });
export const monthTitle = (month: string, t: CT, f: Format) => t('month.title', { month: f.monthTitle(month) });
export const monthTotal = (m: CustomerRevenueMonth) => m.fromNew + m.fromReturning;

/** So với 30 ngày trước đó. Kỳ trước chưa có doanh thu thì không có phần trăm để so. */
export function trendText(now: number, before: number, t: CT, f: Format): { text: string; tone: 'up' | 'down' | 'flat' } {
  if (!before) return { text: t(now ? 'trend.noBefore' : 'trend.none'), tone: 'flat' };
  const p = Math.round(((now - before) / before) * 100);
  if (p === 0) return { text: t('trend.same'), tone: 'flat' };
  const tone = p > 0 ? 'up' : 'down';
  return { text: t(`trend.${tone}`, { p: f.number(Math.abs(p)) }), tone };
}

/** Chữ cái đầu của tên gọi (tiếng Việt: từ cuối). */
export const initial = (name: string) => (name.trim().split(/\s+/).at(-1)?.[0] ?? '?').toLocaleUpperCase('vi');

/** Gợi ý để bấm thay vì gõ. */
export const tagSuggestions = (t: CT) => (['regular', 'vip', 'callBack', 'cancels'] as const).map((k) => t(`suggest.${k}`));

/** Ngày đủ năm theo cách viết của ngôn ngữ đang chọn, tính theo giờ Việt Nam (S413). */
export const visitDay = (iso: string, format: Pick<Format, 'dayMonth'>) => format.dayMonth(vnDate(new Date(iso)), true);
export const showPhone = (phone: string | null, t: CT) => phone?.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3') ?? t('noPhone');

export function daysAgo(iso: string | null, t: CT, now = Date.now()): string {
  if (!iso) return t('ago.never');
  const days = Math.round((Date.parse(vnDate(new Date(now))) - Date.parse(vnDate(new Date(iso)))) / 86_400_000);
  if (days <= 0) return t('ago.today');
  if (days === 1) return t('ago.yesterday');
  if (days < 30) return t('ago.days', { n: days });
  if (days < 365) return t('ago.months', { n: Math.floor(days / 30) });
  return t('ago.years', { n: Math.floor(days / 365) });
}

export function visitText(c: Pick<CustomerSummary, 'orderCount' | 'bookingCount'>, t: CT): string {
  const parts = [c.orderCount ? t('visit.orders', { n: c.orderCount }) : '', c.bookingCount ? t('visit.bookings', { n: c.bookingCount }) : ''].filter(Boolean);
  return parts.join(' · ') || t('visit.none');
}

export function emptyCustomers(tab: CustomerTab, q: string, t: CT): string {
  if (q) return t('empty.search', { q });
  if (tab === 'new') return t('empty.new', { days: CUSTOMER_NEW_DAYS });
  if (tab === 'regular') return t('empty.regular', { n: CUSTOMER_REGULAR_VISITS });
  if (tab === 'lapsed') return t('empty.lapsed', { days: CUSTOMER_LAPSED_DAYS });
  return t('empty.all');
}

export const exportLabel = (n: number, t: CT) => t('export', { n });

export const historyNote = (shown: number, total: number, what: 'orders' | 'bookings', t: CT) =>
  total > shown ? t(`history.${what}`, { shown, total }) : null;

export interface CustomerFilter {
  tab: CustomerTab;
  q: string;
  sort: CustomerSort;
  dir: SortDir;
  page: number;
  size: number;
}

export const DEFAULT_FILTER: CustomerFilter = { tab: 'all', q: '', sort: 'recent', dir: 'desc', page: 1, size: PAGE_SIZES[0] };

/** Bộ lọc nằm trên địa chỉ trang: xem một khách rồi quay lại vẫn đúng chỗ đang tìm. */
export function listQuery({ tab, q, sort, dir, page, size }: CustomerFilter): string {
  const p = new URLSearchParams({ ...(tab !== 'all' ? { muc: tab } : {}), ...(q ? { tim: q } : {}), ...(sort !== 'recent' || dir !== 'desc' ? { sap: `${sort}.${dir}` } : {}), ...pagingParams({ page, size }) });
  return p.size ? `?${p}` : '';
}

export function readFilter(search: string): CustomerFilter {
  const p = new URLSearchParams(search);
  const tab = p.get('muc') as CustomerTab;
  const [sort, dir] = (p.get('sap') ?? '').split('.');
  const known = CUSTOMER_SORTS.includes(sort as CustomerSort) && (dir === 'asc' || dir === 'desc');
  return {
    ...readPaging(p),
    tab: CUSTOMER_TABS.includes(tab) ? tab : 'all',
    q: (p.get('tim') ?? '').slice(0, 80),
    ...(known ? { sort: sort as CustomerSort, dir: dir as SortDir } : { sort: 'recent', dir: 'desc' }),
  };
}

export function addTag(tags: string[], text: string, t: CT): { tags: string[] } | { error: string } {
  const tag = text.replace(/\s+/g, ' ').trim();
  if (!tag) return { error: t('tagError.empty') };
  if (tag.length > MAX_CUSTOMER_TAG_LENGTH) return { error: t('tagError.tooLong', { max: MAX_CUSTOMER_TAG_LENGTH }) };
  const same = tags.find((x) => x.toLocaleLowerCase('vi') === tag.toLocaleLowerCase('vi'));
  if (same) return { error: t('tagError.duplicate', { tag: same }) };
  if (tags.length >= MAX_CUSTOMER_TAGS) return { error: t('tagError.tooMany', { max: MAX_CUSTOMER_TAGS }) };
  return { tags: [...tags, tag] };
}
