/** Chữ và bộ lọc của trang Khách hàng. Mã thuần, có test. */
import {
  CUSTOMER_LAPSED_DAYS, CUSTOMER_NEW_DAYS, CUSTOMER_REGULAR_VISITS, CUSTOMER_SORTS, CUSTOMER_TABS, MAX_CUSTOMER_TAGS, MAX_CUSTOMER_TAG_LENGTH, PAGE_SIZES,
  vnDate, type CustomerRevenueMonth, type CustomerSort, type CustomerSummary, type CustomerTab, type SortDir,
} from '@saas/schema';
import { pagingParams, readPaging } from '../../../lib/pagination';

export const TAB_LABELS: Record<CustomerTab, string> = { all: 'Tất cả khách', new: 'Khách mới', regular: 'Khách quen', lapsed: 'Lâu chưa quay lại' };

/** Nói rõ mỗi nhóm gồm những ai, hiện ngay trong ô số liệu. */
export const TAB_HELP: Record<CustomerTab, string> = {
  all: 'Từng đặt đơn hoặc lịch',
  new: `Đặt lần đầu trong ${CUSTOMER_NEW_DAYS} ngày qua`,
  regular: `Hoàn thành từ ${CUSTOMER_REGULAR_VISITS} lần`,
  lapsed: `Hơn ${CUSTOMER_LAPSED_DAYS} ngày chưa đặt lại`,
};

/** "77%" của tất cả; chưa tới 1% thì nói rõ thay vì ghi 0%. */
export function shareText(part: number, total: number): string {
  if (!total || !part) return '';
  const p = Math.round((part / total) * 100);
  return p < 1 ? 'dưới 1%' : `${p}%`;
}

export const SORT_OPTIONS: { value: `${CustomerSort}.${SortDir}`; label: string }[] = [
  { value: 'recent.desc', label: 'Gần đây nhất' },
  { value: 'recent.asc', label: 'Lâu nhất chưa quay lại' },
  { value: 'spent.desc', label: 'Mua nhiều tiền nhất' },
  { value: 'spent.asc', label: 'Mua ít tiền nhất' },
  { value: 'visits.desc', label: 'Đặt nhiều lần nhất' },
  { value: 'visits.asc', label: 'Đặt ít lần nhất' },
];

/** Bấm tiêu đề cột: cột mới bắt đầu từ lớn tới nhỏ, bấm lại thì đảo chiều. */
export const nextSort = (now: Pick<CustomerFilter, 'sort' | 'dir'>, sort: CustomerSort): Pick<CustomerFilter, 'sort' | 'dir'> => ({ sort, dir: now.sort === sort && now.dir === 'desc' ? 'asc' : 'desc' });

/** Số tiền ngắn cho đầu cột biểu đồ: 950k, 1,2 tr, 3,4 tỷ. */
export function shortVnd(n: number): string {
  const cut = (v: number) => v.toLocaleString('vi-VN', { maximumFractionDigits: v < 10 ? 1 : 0 });
  if (n >= 999_500_000) return `${cut(n / 1e9)} tỷ`;
  if (n >= 999_500) return `${cut(n / 1e6)} tr`;
  return n >= 1000 ? `${cut(n / 1000)}k` : `${n}đ`;
}

export const monthLabel = (month: string) => `T${Number(month.slice(5))}`;
export const monthTitle = (month: string) => `Tháng ${Number(month.slice(5))}/${month.slice(0, 4)}`;
export const monthTotal = (m: CustomerRevenueMonth) => m.fromNew + m.fromReturning;

/** So với 30 ngày trước đó. Kỳ trước chưa có doanh thu thì không có phần trăm để so. */
export function trendText(now: number, before: number): { text: string; tone: 'up' | 'down' | 'flat' } {
  if (!before) return { text: now ? '30 ngày trước đó chưa có doanh thu' : 'Chưa có đơn hoặc lịch hoàn thành', tone: 'flat' };
  const p = Math.round(((now - before) / before) * 100);
  if (p === 0) return { text: 'Bằng 30 ngày trước đó', tone: 'flat' };
  return { text: `${p > 0 ? 'Tăng' : 'Giảm'} ${Math.abs(p).toLocaleString('vi-VN')}% so với 30 ngày trước đó`, tone: p > 0 ? 'up' : 'down' };
}

/** Chữ cái đầu của tên gọi (tiếng Việt: từ cuối). */
export const initial = (name: string) => (name.trim().split(/\s+/).at(-1)?.[0] ?? '?').toLocaleUpperCase('vi');

/** Gợi ý để bấm thay vì gõ. */
export const TAG_SUGGESTIONS = ['Khách quen', 'Khách VIP', 'Cần gọi lại', 'Hay hủy'];

export const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;
export const viDay = (iso: string) => vnDate(new Date(iso)).split('-').reverse().join('/');
export const showPhone = (phone: string | null) => phone?.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3') ?? 'Chưa có số điện thoại';

export function daysAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return 'Chưa có';
  const days = Math.round((Date.parse(vnDate(new Date(now))) - Date.parse(vnDate(new Date(iso)))) / 86_400_000);
  if (days <= 0) return 'Hôm nay';
  if (days === 1) return 'Hôm qua';
  if (days < 30) return `${days} ngày trước`;
  if (days < 365) return `${Math.floor(days / 30)} tháng trước`;
  return `${Math.floor(days / 365)} năm trước`;
}

export function visitText(c: Pick<CustomerSummary, 'orderCount' | 'bookingCount'>): string {
  const parts = [c.orderCount ? `${c.orderCount} đơn` : '', c.bookingCount ? `${c.bookingCount} lịch` : ''].filter(Boolean);
  return parts.join(' · ') || 'Chưa hoàn thành';
}

export function emptyCustomers(tab: CustomerTab, q: string): string {
  if (q) return `Không tìm thấy khách nào khớp “${q}”. Thử tên ngắn hơn hoặc vài số cuối điện thoại.`;
  if (tab === 'new') return `Chưa có khách mới trong ${CUSTOMER_NEW_DAYS} ngày qua.`;
  if (tab === 'regular') return `Chưa có khách nào hoàn thành từ ${CUSTOMER_REGULAR_VISITS} lần. Nhớ bấm “Hoàn thành” cho đơn và lịch đã xong để được tính.`;
  if (tab === 'lapsed') return `Không có khách nào quá ${CUSTOMER_LAPSED_DAYS} ngày chưa quay lại.`;
  return 'Chưa có khách. Khách đặt đơn hoặc đặt lịch sẽ tự hiện ở đây.';
}

export const exportLabel = (n: number) => `Tải ${n.toLocaleString('vi-VN')} khách ra Excel`;

export const historyNote = (shown: number, total: number, what: string) =>
  total > shown ? `Đang hiện ${shown} ${what} mới nhất trong tổng số ${total}.` : null;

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

export function addTag(tags: string[], text: string): { tags: string[] } | { error: string } {
  const tag = text.replace(/\s+/g, ' ').trim();
  if (!tag) return { error: 'Nhập tên nhãn, ví dụ: Khách quen.' };
  if (tag.length > MAX_CUSTOMER_TAG_LENGTH) return { error: `Nhãn tối đa ${MAX_CUSTOMER_TAG_LENGTH} ký tự. Rút ngắn rồi thêm lại.` };
  const same = tags.find((t) => t.toLocaleLowerCase('vi') === tag.toLocaleLowerCase('vi'));
  if (same) return { error: `Khách này đã có nhãn “${same}”.` };
  if (tags.length >= MAX_CUSTOMER_TAGS) return { error: `Mỗi khách tối đa ${MAX_CUSTOMER_TAGS} nhãn. Bỏ bớt một nhãn rồi thêm lại.` };
  return { tags: [...tags, tag] };
}
