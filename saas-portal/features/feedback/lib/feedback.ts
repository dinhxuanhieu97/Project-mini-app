/** Chữ và nút thao tác của trang Phản ánh (S337). Mã thuần, có test. */
import { FEEDBACK_STATUSES, FEEDBACK_STATUS_LABELS, FEEDBACK_TRANSITIONS, FeedbackSettings, type FeedbackStatus } from '@saas/schema';

export type FeedbackAction =
  | { kind: 'progress'; next: 'in_progress'; label: string }
  | { kind: 'reply'; next: 'answered' | 'rejected'; label: string };

/** Nút theo trạng thái hiện tại. Trạng thái cuối chỉ còn sửa nội dung đã gửi. */
export function feedbackActions(status: FeedbackStatus): FeedbackAction[] {
  return FEEDBACK_TRANSITIONS[status].map((next): FeedbackAction => {
    if (next === 'in_progress') return { kind: 'progress', next, label: 'Đang xử lý' };
    if (next === 'answered') return { kind: 'reply', next, label: status === 'answered' ? 'Sửa câu trả lời' : 'Trả lời' };
    if (next === 'rejected') return { kind: 'reply', next, label: status === 'rejected' ? 'Sửa lý do' : 'Không xử lý' };
    throw new Error(`Không có nút cho ${next}`);
  });
}

export const REPLY_COPY: Record<'answered' | 'rejected', { label: string; hint: string; submit: string }> = {
  answered: { label: 'Câu trả lời cho người dân', hint: 'Người dân đọc câu này trong Mini App.', submit: 'Gửi trả lời' },
  rejected: { label: 'Lý do không xử lý', hint: 'Bắt buộc. Người dân đọc lý do này trong Mini App.', submit: 'Lưu lý do' },
};

export const REPLY_MAX = 2000;

/** Kiểm câu trả lời trước khi gửi; undefined = hợp lệ. */
export function replyError(text: string, next: 'answered' | 'rejected'): string | undefined {
  const t = text.trim();
  if (!t) return next === 'rejected' ? 'Nhập lý do không xử lý' : 'Nhập nội dung trả lời';
  if (t.length > REPLY_MAX) return 'Câu trả lời tối đa 2.000 ký tự';
  return undefined;
}

export const STATUS_FILTERS: { value: FeedbackStatus | ''; label: string }[] = [
  { value: '', label: 'Tất cả' },
  ...FEEDBACK_STATUSES.map((s) => ({ value: s, label: FEEDBACK_STATUS_LABELS[s] })),
];

export const emptyFeedback = (status: FeedbackStatus | '') =>
  status ? `Không có phản ánh nào ở mục "${FEEDBACK_STATUS_LABELS[status]}".` : 'Chưa có phản ánh. Phản ánh người dân gửi trong Mini App sẽ hiện ở đây.';

/** Chỉ chủ và quản lý được trả lời, sửa cài đặt (BR-001). */
export const canHandle = (role: 'OWNER' | 'ADMIN' | 'STAFF') => role !== 'STAFF';

/** Danh sách chủ đề đang sửa → dữ liệu gửi lên; bỏ dòng trống ở cuối danh sách. */
export function settingsInput(enabled: boolean, topics: string[]) {
  return { enabled, topics: topics.map((t) => t.trim()).filter(Boolean) };
}

/** Lỗi theo dòng chủ đề: chỉ báo đúng dòng sai, cùng câu chữ với máy chủ. */
export function checkSettings(enabled: boolean, topics: string[]): { list?: string; rows: Record<number, string> } {
  const rows: Record<number, string> = {};
  const seen = new Map<string, number>();
  topics.forEach((raw, n) => {
    const t = raw.trim();
    if (!t) return;
    if (t.length > 80) rows[n] = 'Chủ đề tối đa 80 ký tự';
    else if (seen.has(t)) rows[n] = 'Chủ đề này đã có ở trên';
    else seen.set(t, n);
  });
  const parsed = FeedbackSettings.safeParse(settingsInput(enabled, topics));
  const list = parsed.success || Object.keys(rows).length ? undefined : parsed.error.issues[0]?.message;
  return { ...(list ? { list } : {}), rows };
}

export const MAX_TOPICS = 20;

const PHONE = /^(\d{4})(\d{3})(\d{3})$/;
/** 0912345678 → 0912 345 678 cho dễ đọc khi gọi lại. */
export const formatPhone = (phone: string) => phone.replace(PHONE, '$1 $2 $3');
