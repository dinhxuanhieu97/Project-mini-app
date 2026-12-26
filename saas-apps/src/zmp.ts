/**
 * Cầu nối Zalo Mini App (S16, S100). Mọi lời gọi `zmp-sdk` đi qua đây.
 *
 * - Trong Zalo: gọi API thật của `zmp-sdk` (đã đối chiếu `zmp-sdk@2.54.0`): `followOA({ id })`, `openChat({ type: 'oa', id })`.
 *   Cả hai cần mã Zalo OA của shop (Thông tin cửa hàng → `zaloOaId`).
 * - Trình duyệt thường (dev, xem trước trong Portal): không tải SDK, trả `not_in_zalo`.
 * - SDK chỉ được tải khi cần (`import()`), để bản web không chạy mã khởi tạo của Zalo; test tiêm SDK giả qua `setSdkLoader`.
 * - `merchantId` không cần SDK: `getRouteParams()` của SDK chỉ đọc query của URL, nên deeplink
 *   `https://zalo.me/s/<AppID>/?merchantId=…` đọc bằng `location.search` (xem `launch.ts`).
 */

import type { ZaloCheckoutTicket } from '@saas/schema';

export type ZmpResult = { ok: true } | { ok: false; reason: 'not_in_zalo' | 'no_oa' | 'sdk_error'; detail?: string };

/** Phần của `zmp-sdk/apis` mà runtime dùng. */
export interface ZaloSdk {
  openPhone(args: { phoneNumber: string }): Promise<void>;
  followOA(args: { id: string }): Promise<void>;
  openChat(args: { type: 'oa'; id: string; message?: string }): Promise<void>;
  createOrder(args: ZaloCheckoutTicket): Promise<{ orderId: string }>;
  events: { on(name: string, fn: () => void): unknown; off(name: string, fn: () => void): unknown };
}

/** `EventName.PaymentDone` của SDK: khách xác nhận xong hoặc đóng màn. Có người nghe thì Zalo không chuyển trang app. */
const PAYMENT_DONE = 'action.payment.done';

let loadSdk: () => Promise<ZaloSdk> = () => import('zmp-sdk/apis') as Promise<ZaloSdk>;

/** Chỉ dùng trong test. */
export function setSdkLoader(loader: () => Promise<ZaloSdk>): void {
  loadSdk = loader;
}

/** Zalo mở Mini App trong WebView có user agent chứa "Zalo" (cách SDK tự nhận diện). */
export function isInZalo(userAgent: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  return /zalo/i.test(userAgent);
}

/** Mã Zalo OA là chuỗi số. Rỗng hoặc sai dạng thì coi như shop chưa cài. */
const OA_ID = /^\d{5,25}$/;

async function call(oaId: string | undefined, fn: (sdk: ZaloSdk, id: string) => Promise<void>, userAgent?: string): Promise<ZmpResult> {
  if (!isInZalo(userAgent)) return { ok: false, reason: 'not_in_zalo' };
  const id = oaId?.trim() ?? '';
  if (!OA_ID.test(id)) return { ok: false, reason: 'no_oa' };
  try {
    await fn(await loadSdk(), id);
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: 'sdk_error', detail: e instanceof Error ? e.message : String(e) };
  }
}

/** Mở hộp thoại Quan tâm OA của shop. */
export const followOA = (oaId: string | undefined, userAgent?: string) => call(oaId, (sdk, id) => sdk.followOA({ id }), userAgent);

/** Mở khung chat với OA của shop. */
export const chatOA = (oaId: string | undefined, userAgent?: string) => call(oaId, (sdk, id) => sdk.openChat({ type: 'oa', id }), userAgent);

/**
 * Mở màn xác nhận đơn của Zalo (Checkout SDK). `onDone` chạy khi màn đó đóng, dù khách có xác nhận hay không:
 * kết quả thật phải hỏi máy chủ. Trả `null` khi không mở được. Gọi `stop` để thôi nghe.
 */
export async function openCheckout(ticket: ZaloCheckoutTicket, onDone: () => void): Promise<{ orderId: string; stop: () => void } | null> {
  if (!isInZalo()) return null;
  let stop = () => {};
  try {
    const sdk = await loadSdk();
    sdk.events.on(PAYMENT_DONE, onDone);
    stop = () => void sdk.events.off(PAYMENT_DONE, onDone);
    const { orderId } = await sdk.createOrder(ticket);
    return { orderId, stop };
  } catch {
    stop();
    return null;
  }
}

/** Câu báo cho khách khi thao tác OA không thực hiện được. */
export function oaMessage(kind: 'follow_oa' | 'chat_oa', r: ZmpResult): string | null {
  if (r.ok) return null;
  const what = kind === 'follow_oa' ? 'Quan tâm OA' : 'Chat với cửa hàng';
  if (r.reason === 'not_in_zalo') return kind === 'follow_oa' ? 'Mở Mini App trong Zalo để quan tâm OA của cửa hàng.' : 'Mở Mini App trong Zalo để chat với cửa hàng.';
  if (r.reason === 'no_oa') return `Cửa hàng chưa kết nối Zalo OA nên chưa dùng được nút ${what}.`;
  return `Chưa mở được ${what}. Vui lòng thử lại.`;
}

/** Dùng trình gọi điện của Zalo mobile hoặc liên kết tel của trình duyệt. */
export async function callShopPhone(
  phone: string | undefined,
  dial: (href: string) => void,
  userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent,
): Promise<string | null> {
  const phoneNumber = phone?.replace(/[^\d+]/g, '');
  if (!phoneNumber || !/^\+?\d+$/.test(phoneNumber)) return 'Cửa hàng chưa có số điện thoại';
  try {
    if (isInZalo(userAgent) && /Android|iPhone|iPad|iPod/i.test(userAgent)) {
      await (await loadSdk()).openPhone({ phoneNumber });
    } else {
      dial(`tel:${phoneNumber}`);
    }
    return null;
  } catch {
    return 'Chưa mở được cuộc gọi. Vui lòng thử lại.';
  }
}
