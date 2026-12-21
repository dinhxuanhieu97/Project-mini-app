/** Phản ánh, kiến nghị (S337): gửi, tải ảnh và xem lại qua Public API. Mã thuần, có test. */
import { FEEDBACK_IMAGE_MAX_BYTES, FEEDBACK_MAX_IMAGES, FeedbackInput, FeedbackReceipt, FeedbackSettings } from '@saas/schema';

export const feedbackKey = (merchantId: string) => `saas.feedback.${merchantId}`;

export interface FeedbackImage {
  id: string;
  /** Ảnh xem trước trên máy (object URL), không tải lại từ máy chủ. */
  url: string;
}

export interface FeedbackDraft {
  /** Sinh một lần cho mỗi phiếu: gửi lại sau lỗi mạng không tạo phiếu thứ hai. */
  clientRef: string;
  topic: string;
  content: string;
  images: FeedbackImage[];
  name: string;
  phone: string;
  consent: boolean;
}

export type FeedbackField = 'topic' | 'content' | 'images' | 'name' | 'phone' | 'consent';
export type FeedbackErrors = Partial<Record<FeedbackField, string>>;

export const newDraft = (clientRef: string = crypto.randomUUID(), keep?: Pick<FeedbackDraft, 'name' | 'phone'>): FeedbackDraft => ({
  clientRef,
  topic: '',
  content: '',
  images: [],
  name: keep?.name ?? '',
  phone: keep?.phone ?? '',
  consent: false,
});

export function toInput(d: FeedbackDraft) {
  return {
    clientRef: d.clientRef,
    topic: d.topic,
    content: d.content,
    imageIds: d.images.map((i) => i.id),
    customer: { name: d.name, phone: d.phone },
    consent: d.consent,
  };
}

const FIELD_OF: Record<string, FeedbackField> = { topic: 'topic', content: 'content', imageIds: 'images', name: 'name', phone: 'phone', consent: 'consent' };

/** Đường dẫn lỗi (của Zod ở máy hoặc của máy chủ) về đúng ô trên màn hình. */
export function fieldOf(path: readonly (string | number)[]): FeedbackField | undefined {
  const key = path[0] === 'customer' ? path[1] : path[0];
  return typeof key === 'string' ? FIELD_OF[key] : undefined;
}

export function issuesToErrors(issues: readonly { path: readonly (string | number)[]; message: string }[]): FeedbackErrors {
  const out: FeedbackErrors = {};
  for (const i of issues) {
    const f = fieldOf(i.path);
    if (f) out[f] ??= i.message;
  }
  return out;
}

/** Kiểm ở máy trước khi gửi: báo đúng ô, cùng câu chữ với máy chủ. */
export function checkFeedback(d: FeedbackDraft, topics: readonly string[]): FeedbackErrors {
  const r = FeedbackInput.safeParse(toInput(d));
  const out = r.success ? {} : issuesToErrors(r.error.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message })));
  if (!out.topic && d.topic && !topics.includes(d.topic)) out.topic = 'Chọn chủ đề trong danh sách';
  return out;
}

const base = (apiUrl: string) => `${apiUrl.replace(/\/$/, '')}/v1/public/feedback`;
const q = (merchantId: string) => `merchantId=${encodeURIComponent(merchantId)}`;
const OFFLINE = 'Chưa gửi được phản ánh. Kiểm tra mạng rồi bấm Gửi phản ánh lại, phản ánh sẽ không bị gửi trùng.';
export const UNAVAILABLE = 'Cơ quan chưa nhận phản ánh qua ứng dụng.';

export type SettingsResult = { ok: true; settings: FeedbackSettings } | { ok: false; reason: 'closed' | 'error' };

export async function loadFeedbackSettings(apiUrl: string, merchantId: string, fetchFn: typeof fetch = fetch): Promise<SettingsResult> {
  try {
    const res = await fetchFn(`${base(apiUrl)}/settings?${q(merchantId)}`, { headers: { accept: 'application/json' } });
    if (res.status === 404) return { ok: false, reason: 'closed' };
    if (!res.ok) return { ok: false, reason: 'error' };
    const parsed = FeedbackSettings.safeParse(await res.json());
    return parsed.success ? { ok: true, settings: parsed.data } : { ok: false, reason: 'error' };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

export type SendResult =
  | { ok: true; receipt: FeedbackReceipt }
  /** `closed`: cơ quan vừa tắt nhận phản ánh. `errors`: lỗi theo ô, giữ nguyên chữ đã nhập. */
  | { ok: false; message: string; errors: FeedbackErrors; closed: boolean };

export async function submitFeedback(apiUrl: string, merchantId: string, d: FeedbackDraft, fetchFn: typeof fetch = fetch): Promise<SendResult> {
  try {
    const res = await fetchFn(`${base(apiUrl)}?${q(merchantId)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(toInput(d)),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      const parsed = FeedbackReceipt.safeParse(body);
      return parsed.success ? { ok: true, receipt: parsed.data } : { ok: false, message: OFFLINE, errors: {}, closed: false };
    }
    if (res.status === 404) return { ok: false, message: UNAVAILABLE, errors: {}, closed: true };
    if (res.status === 409 && body.code === 'FEEDBACK_UNAVAILABLE') return { ok: false, message: UNAVAILABLE, errors: {}, closed: true };
    // 400, 429: máy chủ đã viết câu báo cho người dân.
    if (res.status < 500 && typeof body.message === 'string') {
      return { ok: false, message: body.message, errors: Array.isArray(body.issues) ? issuesToErrors(body.issues) : {}, closed: false };
    }
    return { ok: false, message: OFFLINE, errors: {}, closed: false };
  } catch {
    return { ok: false, message: OFFLINE, errors: {}, closed: false };
  }
}

export const IMAGE_TOO_BIG = 'Ảnh quá lớn (tối đa 3 MB). Chọn ảnh khác hoặc chụp lại.';
export const IMAGE_NOT_IMAGE = 'Chỉ gửi được ảnh JPG, PNG hoặc WebP.';
const IMAGE_OFFLINE = 'Chưa tải được ảnh. Kiểm tra mạng rồi chọn lại ảnh.';
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export type UploadResult = { ok: true; id: string } | { ok: false; message: string; closed?: boolean };

/** Kiểm loại và cỡ ảnh trước khi tải, để báo ngay mà không tốn mạng. */
export function checkImage(file: Pick<Blob, 'type' | 'size'>, already: number): string | undefined {
  if (already >= FEEDBACK_MAX_IMAGES) return `Chỉ gửi tối đa ${FEEDBACK_MAX_IMAGES} ảnh.`;
  if (!IMAGE_TYPES.includes(file.type)) return IMAGE_NOT_IMAGE;
  if (file.size > FEEDBACK_IMAGE_MAX_BYTES) return IMAGE_TOO_BIG;
  return undefined;
}

export async function uploadFeedbackImage(apiUrl: string, merchantId: string, file: Blob, fetchFn: typeof fetch = fetch): Promise<UploadResult> {
  try {
    const res = await fetchFn(`${base(apiUrl)}/images?${q(merchantId)}`, {
      method: 'POST',
      headers: { 'content-type': file.type, accept: 'application/json' },
      body: file,
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && typeof body.id === 'string') return { ok: true, id: body.id };
    if (res.status === 409 && body.code === 'FEEDBACK_UNAVAILABLE') return { ok: false, message: UNAVAILABLE, closed: true };
    if (res.status === 413 && body.code === 'FILE_TOO_LARGE') return { ok: false, message: IMAGE_TOO_BIG };
    if (res.status === 400 && !body.issues) return { ok: false, message: IMAGE_NOT_IMAGE };
    if (res.status < 500 && typeof body.message === 'string') return { ok: false, message: body.message };
    return { ok: false, message: IMAGE_OFFLINE };
  } catch {
    return { ok: false, message: IMAGE_OFFLINE };
  }
}

export type ReceiptResult = { ok: true; receipt: FeedbackReceipt } | { ok: false; reason: 'gone' | 'error' };

export async function loadFeedback(apiUrl: string, merchantId: string, ref: string, fetchFn: typeof fetch = fetch): Promise<ReceiptResult> {
  try {
    const res = await fetchFn(`${base(apiUrl)}/${encodeURIComponent(ref)}?${q(merchantId)}`, { headers: { accept: 'application/json' } });
    if (res.status === 404) return { ok: false, reason: 'gone' };
    if (!res.ok) return { ok: false, reason: 'error' };
    const parsed = FeedbackReceipt.safeParse(await res.json());
    return parsed.success ? { ok: true, receipt: parsed.data } : { ok: false, reason: 'error' };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/** Ảnh của phiếu đã gửi: đọc qua đường dẫn gắn với mã gửi (no-store), không có URL công khai. */
export const feedbackImageUrl = (apiUrl: string, merchantId: string, ref: string, imageId: string) =>
  `${base(apiUrl)}/${encodeURIComponent(ref)}/images/${encodeURIComponent(imageId)}?${q(merchantId)}`;

/** Cạnh dài tối đa sau khi nén. Ảnh điện thoại 12 MP thường còn khoảng 300–600 KB. */
export const MAX_SIDE = 1600;
/** Ảnh nhỏ hơn mức này và không quá to thì gửi nguyên, không nén lại. */
export const COMPRESS_OVER = 1024 * 1024;

/** Kích thước sau khi thu nhỏ, giữ tỉ lệ; null = không cần thu. */
export function scaledSize(width: number, height: number, max = MAX_SIDE): { width: number; height: number } | null {
  const side = Math.max(width, height);
  if (side <= max) return null;
  const k = max / side;
  return { width: Math.round(width * k), height: Math.round(height * k) };
}
