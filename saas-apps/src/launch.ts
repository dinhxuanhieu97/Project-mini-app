import { validateAppConfig, type AppConfig } from '@saas/schema';

/**
 * Phiên bản của chính bản runtime này (bản đã gửi Zalo thẩm định).
 * Config chỉ được bật khối/tính năng nằm trong RUNTIME_CAPABILITIES[RUNTIME_VERSION] (ADR-001 D2).
 */
export const RUNTIME_VERSION = 1;

export interface Launch {
  merchant: { id: string; name: string };
  app: { id: string; releaseVersion: number };
  config: AppConfig;
  /** Bản nháp xem thử (quét QR trong Portal), không phải bản khách đang dùng. */
  preview?: boolean;
  /** Xem mẫu trong Kho mẫu (`?mau=`, S336): không phải cửa hàng thật, không đặt được. */
  demo?: boolean;
}

export type LaunchResult =
  | { ok: true; launch: Launch }
  | { ok: false; reason: 'missing_merchant' | 'template_missing' | 'not_published' | 'preview_expired' | 'incompatible' | 'network' | 'server'; detail?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lấy merchantId từ query (?merchantId=). Trong Zalo, tham số này đến từ deeplink/QR của shop. */
export function merchantIdFrom(search: string): string | null {
  const id = new URLSearchParams(search).get('merchantId')?.trim() ?? '';
  return UUID.test(id) ? id.toLowerCase() : null;
}

/** null là không có tham số, chuỗi rỗng là đã yêu cầu xem thử nhưng mã sai. */
export function previewFrom(search: string): string | null {
  const values = new URLSearchParams(search).getAll('preview');
  if (!values.length) return null;
  const code = values[0]!;
  return values.length === 1 && /^[A-Za-z0-9_-]{1,200}\.[A-Za-z0-9_-]{1,200}$/.test(code) ? code : '';
}

export function publicReadUrl(apiUrl: string, path: string, merchantId: string, preview: string | null): string {
  const query = new URLSearchParams({ merchantId });
  if (preview !== null) query.set('preview', preview);
  return `${apiUrl.replace(/\/$/, '')}/v1/public/${path}?${query}`;
}

/**
 * Gọi Public API lấy bản đã phát hành rồi kiểm tra lại config ở phía runtime:
 * API cũ hơn/mới hơn hoặc dữ liệu hỏng không được làm vỡ app, và runtime không vẽ
 * khối nằm ngoài khả năng đã được thẩm định.
 */
export async function loadLaunch(apiUrl: string, merchantId: string | null, fetchFn: typeof fetch = fetch, preview: string | null = null): Promise<LaunchResult> {
  if (preview === '') return { ok: false, reason: 'preview_expired' };
  if (!merchantId) return { ok: false, reason: 'missing_merchant' };
  let res: Response;
  try {
    res = await fetchFn(publicReadUrl(apiUrl, 'miniapp-launch', merchantId, preview), {
      headers: { accept: 'application/json' },
    });
  } catch (e) {
    return { ok: false, reason: 'network', detail: e instanceof Error ? e.message : String(e) };
  }
  if (res.status === 401 && preview) {
    try {
      await res.text();
    } catch {
      // A failed body read does not change the expired preview response.
    }
    return { ok: false, reason: 'preview_expired' };
  }
  if (res.status === 404) return { ok: false, reason: 'not_published' };
  if (!res.ok) return { ok: false, reason: 'server', detail: `HTTP ${res.status}` };

  let body: { merchant?: Launch['merchant']; app?: Launch['app']; config?: unknown; preview?: boolean };
  try {
    body = await res.json();
  } catch {
    return { ok: false, reason: 'server', detail: 'Phản hồi không phải JSON' };
  }
  if (!body.merchant || !body.app) return { ok: false, reason: 'server', detail: 'Thiếu merchant/app' };

  const v = validateAppConfig(body.config, { runtimeVersion: RUNTIME_VERSION });
  if (!v.ok) return { ok: false, reason: 'incompatible', detail: v.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
  return { ok: true, launch: { merchant: body.merchant, app: body.app, config: v.config, ...(preview && body.preview ? { preview: true } : {}) } };
}
