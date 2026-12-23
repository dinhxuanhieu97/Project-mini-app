/** Chữ và nút thao tác của trang Phản ánh (S337). Mã thuần, có test. */
import { FEEDBACK_STATUSES, FEEDBACK_TRANSITIONS, type FeedbackStatus } from '@saas/schema';
import type { T } from '../../../lib/i18n/messages';

export type FeedbackAction =
  | { kind: 'progress'; next: 'in_progress'; label: string }
  | { kind: 'reply'; next: 'answered' | 'rejected'; label: string };

/** Nút theo trạng thái hiện tại. Trạng thái cuối chỉ còn sửa nội dung đã gửi. */
export function feedbackActions(status: FeedbackStatus, t: T<'feedback'>): FeedbackAction[] {
  return FEEDBACK_TRANSITIONS[status].map((next): FeedbackAction => {
    if (next === 'in_progress') return { kind: 'progress', next, label: t('action.in_progress') };
    if (next === 'answered') return { kind: 'reply', next, label: t(status === 'answered' ? 'action.editAnswer' : 'action.answer') };
    if (next === 'rejected') return { kind: 'reply', next, label: t(status === 'rejected' ? 'action.editReason' : 'action.reject') };
    throw new Error(`feedbackActions: ${next}`);
  });
}

export const REPLY_MAX = 2000;

/** Kiểm câu trả lời trước khi gửi; undefined = hợp lệ. */
export function replyError(text: string, next: 'answered' | 'rejected', t: T<'feedback'>): string | undefined {
  const reply = text.trim();
  if (!reply) return t(next === 'rejected' ? 'reply.missingReason' : 'reply.missing');
  if (reply.length > REPLY_MAX) return t('reply.tooLong', { max: REPLY_MAX });
  return undefined;
}

/** Rỗng = tất cả. */
export const STATUS_FILTERS: readonly (FeedbackStatus | '')[] = ['', ...FEEDBACK_STATUSES];
export const filterLabel = (status: FeedbackStatus | '', t: T<'feedback'>) => (status ? t(`status.${status}`) : t('filter.all'));

export const emptyFeedback = (status: FeedbackStatus | '', t: T<'feedback'>) => (status ? t('emptyFilter', { status: t(`status.${status}`) }) : t('empty'));

/** Chỉ chủ và quản lý được trả lời, sửa cài đặt (BR-001). */
export const canHandle = (role: 'OWNER' | 'ADMIN' | 'STAFF') => role !== 'STAFF';

export const MAX_TOPICS = 20;
const MAX_TOPIC = 80;

/** Danh sách chủ đề đang sửa → dữ liệu gửi lên; bỏ dòng trống ở cuối danh sách. */
export function settingsInput(enabled: boolean, topics: string[]) {
  return { enabled, topics: topics.map((t) => t.trim()).filter(Boolean) };
}

/** Lỗi theo dòng chủ đề: chỉ báo đúng dòng sai, cùng luật với máy chủ (`FeedbackSettings`). */
export function checkSettings(topics: string[], t: T<'feedback'>): { list?: string; rows: Record<number, string> } {
  const rows: Record<number, string> = {};
  const seen = new Map<string, number>();
  topics.forEach((raw, n) => {
    const topic = raw.trim();
    if (!topic) return;
    if (topic.length > MAX_TOPIC) rows[n] = t('settings.tooLong', { max: MAX_TOPIC });
    else if (seen.has(topic)) rows[n] = t('settings.duplicate');
    else seen.set(topic, n);
  });
  if (Object.keys(rows).length) return { rows };
  const list = seen.size === 0 ? t('settings.needOne') : seen.size > MAX_TOPICS ? t('settings.tooMany', { max: MAX_TOPICS }) : undefined;
  return { ...(list ? { list } : {}), rows };
}

const PHONE = /^(\d{4})(\d{3})(\d{3})$/;
/** 0912345678 → 0912 345 678 cho dễ đọc khi gọi lại. */
export const formatPhone = (phone: string) => phone.replace(PHONE, '$1 $2 $3');
