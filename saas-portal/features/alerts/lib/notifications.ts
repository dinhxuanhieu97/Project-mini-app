import { type BookingStatus, type FeedbackStatus, type OrderStatus } from '@saas/schema';
import type { T } from '../../../lib/i18n/messages';

/** Trạng thái đơn và lịch lấy đúng chữ của hai màn đó. */
export interface NoticeText {
  alerts: T<'alerts'>;
  orders: T<'orders'>;
  bookings: T<'bookings'>;
}

export type NoticeHistoryItem = { id: string; entityId: string; code: string; at: string } & (
  { kind: 'order'; status: OrderStatus } | { kind: 'booking'; status: BookingStatus } | { kind: 'feedback'; status: FeedbackStatus }
);

export interface PortalNotice {
  id: string;
  title: string;
  detail: string;
  href: string;
  tone: 'info' | 'warn' | 'error';
  at?: string;
}

export type PlanReminder = { tone: 'warn' | 'error'; text: string };
export type InvoiceReminder = { pending: number; overdue: number };

export function buildNotices(history: NoticeHistoryItem[], text: NoticeText, plan?: PlanReminder | null, invoices?: InvoiceReminder): PortalNotice[] {
  const t = text.alerts;
  const items: PortalNotice[] = [];
  if (plan) {
    items.push({ id: `plan:${plan.tone}:${plan.text}`, title: t(plan.tone === 'error' ? 'notice.planExpired' : 'notice.planExpiring'), detail: plan.text, href: '/usage', tone: plan.tone });
  }
  if (invoices && invoices.pending > 0) {
    items.push({
      id: `invoices:${invoices.pending}:${invoices.overdue}`,
      title: t('notice.invoices'),
      detail: invoices.overdue ? t('notice.invoicesOverdue', { n: invoices.pending, overdue: invoices.overdue }) : t('notice.invoicesDetail', { n: invoices.pending }),
      href: '/platform/invoices',
      tone: invoices.overdue ? 'warn' : 'info',
    });
  }
  for (const item of history) {
    const notice = item.kind === 'feedback'
      ? { title: t('notice.feedback', { code: item.code }), detail: t(`feedbackStatus.${item.status}`), href: '/feedback' }
      : item.kind === 'order'
        ? { title: t('notice.order', { code: item.code }), detail: text.orders(`status.${item.status}`), href: '/orders' }
        : { title: t('notice.booking', { code: item.code }), detail: text.bookings(`status.${item.status}`), href: '/bookings' };
    items.push({ id: item.id, ...notice, tone: 'info', at: item.at });
  }
  return items;
}

export const readKey = (userId: string, merchantId: string) => `portal.notices.read:${userId}:${merchantId}`;
// API trả tối đa 50 mục. Giữ thêm chỗ cho một nhắc gói và một nhắc hóa đơn.
const KEEP = 52;

export function groupNotices(items: PortalNotice[], read: string[]) {
  const readIds = new Set(read);
  return { fresh: items.filter((item) => !readIds.has(item.id)), seen: items.filter((item) => readIds.has(item.id)) };
}

export function markRead(items: PortalNotice[], previous: string[], selected: string[]): string[] {
  const currentIds = new Set(items.map((item) => item.id));
  const readIds = new Set([...previous, ...selected]);
  // Giữ các mục đang hiển thị khi loại bớt ID cũ khỏi bộ nhớ.
  const inactive = [...readIds].filter((id) => !currentIds.has(id));
  const active = items.filter((item) => readIds.has(item.id)).map((item) => item.id);
  return [...inactive, ...active].slice(-KEEP);
}

export function parseRead(raw: string | null): string[] {
  try {
    const value: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export const badgeText = (n: number) => (n > 99 ? '99+' : String(n));

/** Mục đang mở nằm trong trang `href` (kể cả trang con, ví dụ /orders/DH-1). */
export const isUnder = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

/** Số thông báo chưa đọc theo trang đích: chuông và menu bên trái cùng đọc từ đây. */
export function unreadByHref(fresh: PortalNotice[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of fresh) counts[item.href] = (counts[item.href] ?? 0) + 1;
  return counts;
}

/** Mở một trang thì các thông báo trỏ tới trang đó thành đã đọc. Trả về ID cần ghi thêm, rỗng nếu không còn gì. */
export function idsOpenedBy(path: string, fresh: PortalNotice[]): string[] {
  return fresh.filter((item) => isUnder(path, item.href)).map((item) => item.id);
}

/**
 * Số hiện ở một mục menu: lớn hơn của "việc đang chờ xử lý" và "thông báo chưa đọc".
 * Mở mục thì thông báo thành đã đọc nên số giảm, nhưng việc chờ xác nhận vẫn còn đó cho tới khi xử lý xong.
 */
export function menuCount(waiting: number, unread: number): { count: number; kind: 'waiting' | 'unread' } {
  return unread > waiting ? { count: unread, kind: 'unread' } : { count: waiting, kind: 'waiting' };
}
