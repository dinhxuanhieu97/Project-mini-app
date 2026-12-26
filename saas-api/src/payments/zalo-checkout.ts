import { createHmac } from 'node:crypto';
import type { ZaloCheckoutTicket } from '@saas/schema';
import { z } from 'zod';
import { isUuid } from '../common/errors';
import { sameMac } from './gateway-adapter';

/**
 * Zalo Checkout SDK, phần trả khi nhận (ADR-009). Đối chiếu tài liệu cập nhật 15/12/2026 tại
 * docs.zaloplatforms.com/docs/MA/checkoutSdk: createOrder, notify, callback, getOrderStatus, updateOrderStatus.
 */
export type ZaloCheckoutEnv = 'sandbox' | 'production';

export interface CheckoutApp {
  /** Mini App ID. Mọi chữ ký dùng số này, không dùng Zalo App ID. */
  miniAppId: string;
  zaloAppId: string;
  key: string;
}

const API = 'https://payment-mini.zalo.me/api/transaction';
const TIMEOUT_MS = 10_000;

const hmac = (key: string, text: string) => createHmac('sha256', key).update(text).digest('hex');

/** Các trường xếp theo từ điển, `key=value` nối bằng `&`; giá trị là object thì đổi ra JSON. */
export const sortedText = (data: Record<string, unknown>): string =>
  Object.keys(data)
    .sort()
    .map((k) => `${k}=${typeof data[k] === 'object' ? JSON.stringify(data[k]) : data[k]}`)
    .join('&');

/** Tham số `createOrder` của một đơn. Không chứa tên, số điện thoại hay địa chỉ khách. */
export function codTicket(app: CheckoutApp, env: ZaloCheckoutEnv, order: { id: string; merchantId: string; code: string; total: number }): ZaloCheckoutTicket {
  const params = {
    amount: order.total,
    desc: `Đơn hàng ${order.code}`,
    item: [{ id: order.code, amount: order.total }],
    extradata: JSON.stringify({ orderId: order.id, merchantId: order.merchantId }),
    method: JSON.stringify({ id: env === 'sandbox' ? 'COD_SANDBOX' : 'COD', isCustom: false }),
  };
  return { ...params, mac: hmac(app.key, sortedText(params)) };
}

/** Khách còn cần xác nhận đơn: cửa hàng chưa giao và chưa thu đủ tiền. */
export const confirmable = (o: { status: string; total: unknown; paid_amount: unknown }) => (o.status === 'new' || o.status === 'confirmed') && Number(o.paid_amount) < Number(o.total);

/** Chưa thử thật nên chưa rõ bản sandbox gửi `COD` hay `COD_SANDBOX`: nhận cả hai. */
const isCod = (method: string) => method === 'COD' || method === 'COD_SANDBOX';

export const ZaloOrderId = z.string().regex(/^[\w.-]{1,100}$/);
const Notify = z.object({ data: z.object({ appId: z.coerce.string(), orderId: z.coerce.string().pipe(ZaloOrderId), method: z.string() }), mac: z.string() });

/** Lời báo khách đã xác nhận. `null`: không phải của Zalo gửi cho app này, hoặc không phải đơn trả khi nhận. */
export function readNotify(app: CheckoutApp, body: unknown): { appId: string; zaloOrderId: string } | null {
  const r = Notify.safeParse(body);
  if (!r.success) return null;
  const { appId, orderId, method } = r.data.data;
  if (!sameMac(hmac(app.key, `appId=${appId}&orderId=${orderId}&method=${method}`), r.data.mac)) return null;
  return (appId === app.miniAppId || appId === app.zaloAppId) && isCod(method) ? { appId, zaloOrderId: orderId } : null;
}

export function callbackSigned(app: CheckoutApp, body: unknown): boolean {
  const b = body as { data?: unknown; overallMac?: unknown } | null;
  return !!b?.data && typeof b.data === 'object' && sameMac(hmac(app.key, sortedText(b.data as Record<string, unknown>)), b.overallMac);
}

export interface ZaloOrder {
  amount: number;
  /** Đơn của mình mà Zalo trả lại trong `extradata`; trống khi Zalo không trả. */
  ref?: { orderId: string; merchantId: string };
}

function readRef(raw: unknown): ZaloOrder['ref'] {
  if (typeof raw !== 'string') return undefined;
  for (const read of [() => decodeURIComponent(raw), () => raw]) {
    try {
      const { orderId, merchantId } = JSON.parse(read());
      if (isUuid(orderId) && isUuid(merchantId)) return { orderId, merchantId };
    } catch {
      // Thử cách đọc kế tiếp.
    }
  }
  return undefined;
}

/** Hỏi Zalo về một đơn. `null`: không hỏi được, không có đơn đó, hoặc không phải đơn trả khi nhận. */
export async function getZaloOrder(app: CheckoutApp, zaloOrderId: string, fetchFn: typeof fetch): Promise<ZaloOrder | null> {
  const mac = hmac(app.key, `appId=${app.miniAppId}&orderId=${zaloOrderId}&privateKey=${app.key}`);
  try {
    const res = await fetchFn(`${API}/get-status?${new URLSearchParams({ orderId: zaloOrderId, appId: app.miniAppId, mac })}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = (await res.json()) as any;
    // Tài liệu không ghi rõ kết quả nằm ở gốc hay trong `data`.
    const d = body?.data ?? body;
    const amount = Number(d?.amount);
    if (!res.ok || !Number.isSafeInteger(amount) || amount <= 0 || (d.method && !isCod(d.method))) return null;
    const ref = readRef(d.extradata);
    return { amount, ...(ref ? { ref } : {}) };
  } catch {
    return null;
  }
}

/** Báo Zalo kết quả của đơn: 1 đã thu tiền, -1 đã hủy. */
export async function reportCod(app: CheckoutApp, zaloOrderId: string, resultCode: 1 | -1, fetchFn: typeof fetch): Promise<{ ok: boolean; error?: unknown }> {
  const mac = hmac(app.key, `appId=${app.miniAppId}&orderId=${zaloOrderId}&resultCode=${resultCode}&privateKey=${app.key}`);
  try {
    const res = await fetchFn(`${API}/${app.miniAppId}/cod-callback-payment`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ appId: app.miniAppId, orderId: zaloOrderId, resultCode, mac }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await res.json()) as { err?: unknown; error?: unknown };
    const error = body.err ?? body.error;
    return res.ok && error === 0 ? { ok: true } : { ok: false, error: error ?? res.status };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.name : 'lỗi mạng' };
  }
}
