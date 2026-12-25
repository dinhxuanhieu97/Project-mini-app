/** Báo đơn mới trên Portal và ô nhập email. Mã thuần, có test. */

/** Máy chủ gửi mail hay dùng (chép từ PNTicket). */
export const SMTP_PRESETS = [
  { id: 'gmail', label: 'Gmail', host: 'smtp.gmail.com', port: 465 },
  { id: 'outlook', label: 'Outlook / Microsoft 365', host: 'smtp.office365.com', port: 587 },
  { id: 'zoho', label: 'Zoho Mail', host: 'smtp.zoho.com', port: 465 },
] as const;
export type SmtpPresetId = (typeof SMTP_PRESETS)[number]['id'] | 'custom';
export const presetFor = (host: string, port: number): SmtpPresetId => SMTP_PRESETS.find((p) => p.host === host && p.port === port)?.id ?? 'custom';

/** Mỗi dòng hoặc dấu phẩy, chấm phẩy một địa chỉ; bỏ dòng trống và trùng. */
export function parseRecipients(text: string): string[] {
  const seen = new Map<string, string>();
  for (const raw of text.split(/[\n,;]+/)) {
    const v = raw.trim();
    if (v && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v);
  }
  return [...seen.values()];
}

/**
 * Đơn hoặc lịch hẹn cần báo: mục mới nhất khác lần xem trước và lớn hơn (mã UUIDv7 tăng theo thời gian).
 * `seen === undefined` là lần hỏi đầu tiên: chỉ ghi nhớ, không báo.
 */
export function newArrival<T extends { id: string; status: string }>(seen: string | undefined, summary: { newCount: number; latest?: T }): { seen: string; arrived?: T } {
  const latest = summary.latest;
  if (!latest) return { seen: seen ?? '' };
  const isNew = seen !== undefined && latest.id > seen && latest.status === 'new';
  return { seen: seen !== undefined && seen > latest.id ? seen : latest.id, ...(isNew ? { arrived: latest } : {}) };
}

export const tabTitle = (newCount: number) => (newCount > 0 ? `(${newCount}) Mini App Portal` : 'Mini App Portal');

const feedChanges = new EventTarget();

/** Trang vừa đổi trạng thái một mục thì gọi, để số đếm ở menu hỏi lại ngay thay vì chờ nhịp sau (S347). */
export const feedChanged = (url: string) => void feedChanges.dispatchEvent(new Event(url));

export function onFeedChanged(url: string, run: () => void): () => void {
  feedChanges.addEventListener(url, run);
  return () => feedChanges.removeEventListener(url, run);
}

/**
 * Hai ô mật khẩu hiện chữ mờ `***********` khi cấu hình đã lưu đúng như đang thấy:
 * form chưa bị sửa, lần lưu không lỗi và lần gửi thư gần nhất không lỗi.
 */
export const showSavedMask = (settings: { lastError?: string } | null, dirty: boolean, error: unknown) =>
  !!settings && !settings.lastError && !dirty && !error;
