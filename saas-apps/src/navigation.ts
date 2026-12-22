/** Ngăn xếp màn hình trong app. Mã thuần, có test. */
import type { BookingReceipt, FeedbackReceipt, Link, OrderReceipt, SystemPage } from '@saas/schema';

export type View =
  | { page: Exclude<SystemPage, 'products'> }
  | { page: 'products'; categoryId?: string | null }
  | { page: 'product'; id: string }
  | { page: 'post'; id: string }
  | { page: 'service'; id: string }
  | { page: 'checkout' }
  | { page: 'privacy' }
  | { page: 'search'; query: string }
  | { page: 'booking'; serviceId: string }
  | { page: 'booked'; receipt: BookingReceipt }
  | { page: 'ordered'; ref: string; receipt: OrderReceipt }
  | { page: 'feedback-mine' }
  | { page: 'feedback-sent'; ref: string; receipt: FeedbackReceipt };

export interface Nav {
  stack: View[];
}

const HOME: View = { page: 'home' };
export const INITIAL_NAV: Nav = { stack: [HOME] };
const MAX_DEPTH = 20;

export const current = (nav: Nav): View => nav.stack[nav.stack.length - 1] ?? HOME;
export const go = (nav: Nav, view: View): Nav => ({ stack: [...nav.stack, view].slice(-MAX_DEPTH) });
export const back = (nav: Nav): Nav => (nav.stack.length > 1 ? { stack: nav.stack.slice(0, -1) } : INITIAL_NAV);
/** Bấm tab dưới cùng: bắt đầu lại từ tab đó, nút quay lại đưa về Trang chủ. */
export const tab = (page: SystemPage): Nav => ({ stack: page === 'home' ? [HOME] : [HOME, { page }] });

/** Liên kết mở được trong app; null = hành động do runtime xử lý (OA hoặc gọi điện). */
export function openLink(link: Link): View | null {
  if (link.kind === 'page') return { page: link.page };
  if (link.kind === 'category') return { page: 'products', categoryId: link.id };
  if (link.kind === 'product') return { page: 'product', id: link.id };
  if (link.kind === 'service') return { page: 'service', id: link.id };
  if (link.kind === 'post') return { page: 'post', id: link.id };
  return null;
}
