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
}

export type LaunchResult =
  | { ok: true; launch: Launch }
  | { ok: false; reason: 'missing_merchant' | 'not_published' | 'preview_expired' | 'incompatible' | 'network' | 'server'; detail?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lấy merchantId từ query (?merchantId=). Trong Zalo, tham số này đến từ deeplink/QR của shop. */
export function merchantIdFrom(search: string): string | null {
  const id = new URLSearchParams(search).get('merchantId')?.trim() ?? '';
  return UUID.test(id) ? id.toLowerCase() : null;
}

/** Mã xem thử bản nháp từ query (?preview=). Chỉ chấp nhận ký tự của token; chuỗi lạ coi như không có. */
export function previewFrom(search: string): string | null {
  const t = new URLSearchParams(search).get('preview')?.trim() ?? '';
  return /^[A-Za-z0-9_-]{1,200}\.[A-Za-z0-9_-]{1,200}$/.test(t) ? t : null;
}

/**
 * Gọi Public API lấy bản đã phát hành rồi kiểm tra lại config ở phía runtime:
 * API cũ hơn/mới hơn hoặc dữ liệu hỏng không được làm vỡ app, và runtime không vẽ
 * khối nằm ngoài khả năng đã được thẩm định.
 */
export async function loadLaunch(apiUrl: string, merchantId: string | null, fetchFn: typeof fetch = fetch, preview: string | null = null): Promise<LaunchResult> {
  if (!merchantId) return { ok: false, reason: 'missing_merchant' };
  let res: Response;
  try {
    res = await fetchFn(`${apiUrl.replace(/\/$/, '')}/v1/public/miniapp-launch?merchantId=${encodeURIComponent(merchantId)}${preview ? `&preview=${encodeURIComponent(preview)}` : ''}`, {
      headers: { accept: 'application/json' },
    });
  } catch (e) {
    return { ok: false, reason: 'network', detail: e instanceof Error ? e.message : String(e) };
  }
  if (res.status === 401 && preview) return { ok: false, reason: 'preview_expired' };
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
