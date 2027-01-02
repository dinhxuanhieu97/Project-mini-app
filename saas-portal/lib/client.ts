import { browserT } from './i18n/browser';

export const MERCHANT_SUSPENDED = 'saas:merchant-suspended';
export const FEATURES_CHANGED = 'saas:features-changed';

/** Gọi API qua proxy của Portal. Token nằm trong cookie HttpOnly, mã ở trình duyệt không chạm tới. */
export class ApiFail extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues: { path: (string | number)[]; message: string }[] = [],
  ) {
    super(message);
  }
}

/** Bản nháp đã được sửa ở nơi khác kể từ lúc đọc. */
export const isPublishReplace = (e: unknown): e is ApiFail => e instanceof ApiFail && e.code === 'PUBLISH_REPLACES_SHOP';
export const isRevisionConflict = (e: unknown) => e instanceof ApiFail && e.code === 'REVISION_CONFLICT';

/** Câu lỗi để hiện cho chủ tiệm. Lỗi 5xx không có `code` là lỗi ngoài dự kiến, `message` là câu tiếng Anh của máy chủ nên không dùng (S462). */
export function failMessage(status: number, body: { code?: string; message?: string }): string | undefined {
  return status >= 500 && !body.code ? browserT('errors')('upstream') : body.message;
}

export async function api<T>(
  url: string,
  opts: { method?: string; json?: unknown; file?: File; merchantId?: string } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.json !== undefined) headers['content-type'] = 'application/json';
  if (opts.file) headers['content-type'] = opts.file.type;
  if (opts.merchantId) headers['x-merchant-id'] = opts.merchantId;
  let res: Response;
  try {
    res = await fetch(url, { method: opts.method ?? 'GET', headers, body: opts.file ?? (opts.json !== undefined ? JSON.stringify(opts.json) : undefined) });
  } catch {
    throw new ApiFail(0, 'NETWORK', browserT('errors')('network'));
  }
  if (res.status === 204) return undefined as T;
  // Đọc ra chữ trước: thân rỗng là hợp lệ, còn thân đứt giữa chừng hay không phải JSON thì không được coi là `{}` (S481).
  let body: any = {};
  let unreadable = false;
  try {
    const text = await res.text();
    if (text) body = JSON.parse(text);
  } catch {
    unreadable = true;
  }
  if (!res.ok) {
    if (res.status === 401 && url.startsWith('/api/proxy/')) window.location.replace('/login');
    // Tính năng vừa bị tắt trong lúc trang đang mở: khung đọc lại để ẩn đúng phần (S557).
    if (body.code === 'MERCHANT_SUSPENDED') window.dispatchEvent(new Event(MERCHANT_SUSPENDED));
    if (body.code === 'FEATURE_DISABLED') window.dispatchEvent(new Event(FEATURES_CHANGED));
    throw new ApiFail(res.status, body.code ?? 'ERROR', failMessage(res.status, body) ?? browserT('errors')('status', { status: res.status }), body.issues);
  }
  // Yêu cầu ghi đã được máy chủ nhận: phải nhắc kiểm tra, không thì người dùng bấm lại và tạo trùng.
  if (unreadable) throw new ApiFail(res.status, 'BAD_RESPONSE', browserT('errors')(opts.method && opts.method !== 'GET' ? 'unreadableWrite' : 'unreadable'));
  return body as T;
}
