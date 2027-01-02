/** Gửi và xem lại đơn qua Public API. */
import { GATEWAY_PROVIDERS, GatewayPayment, OrderCustomer, OrderInput, OrderQuote, OrderReceipt, PickupCustomer, ZaloCheckoutTicket, isGateway, type Fulfillment, type PaymentMethod, type QuoteInput } from '@saas/schema';

export interface CustomerForm {
  name: string;
  phone: string;
  address: string;
  note: string;
}
export type CustomerErrors = Partial<Record<'name' | 'phone' | 'address', string>>;
export const EMPTY_CUSTOMER: CustomerForm = { name: '', phone: '', address: '', note: '' };

/** Cách nhận khách đã chọn; giữ ở App để mở trang khác rồi quay lại không phải chọn lại. */
export interface PickupChoice {
  fulfillment?: Fulfillment;
  branchId?: string;
}

/** Tới lấy thì không cần địa chỉ. */
export function checkCustomer({ note: _note, address, ...customer }: CustomerForm, fulfillment: Fulfillment = 'delivery'): CustomerErrors {
  const r = fulfillment === 'pickup' ? PickupCustomer.safeParse(customer) : OrderCustomer.safeParse({ ...customer, address });
  if (r.success) return {};
  const out: CustomerErrors = {};
  for (const i of r.error.issues) out[i.path[0] as keyof CustomerErrors] ??= i.message;
  return out;
}

export type SubmitResult =
  | { ok: true; receipt: OrderReceipt }
  /** `stale`: giá hoặc hàng đã đổi, cần tải lại nội dung. */
  | Failure;

const base = (apiUrl: string) => `${apiUrl.replace(/\/$/, '')}/v1/public/orders`;
const OFFLINE = 'Chưa gửi được đơn. Kiểm tra mạng rồi bấm Đặt hàng lại, đơn sẽ không bị tạo trùng.';

/** `usedUp`: máy chủ từ chối mã vì số điện thoại này đã dùng hết lượt. */
type Failure = { ok: false; message: string; stale: boolean; code?: string; usedUp?: boolean };

/** Gửi lên và đọc câu trả lời. `offline` là câu hiện khi mất mạng, máy chủ lỗi hoặc trả lời lạ. */
async function post<T>(url: string, input: unknown, read: (body: unknown) => T | undefined, offline: string, fetchFn: typeof fetch): Promise<{ ok: true; value: T } | Failure> {
  const failed: Failure = { ok: false, message: offline, stale: false };
  try {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(input),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      const value = read(body);
      return value === undefined ? failed : { ok: true, value };
    }
    if (res.status === 404) return { ok: false, message: 'Cửa hàng đang tạm ngưng nhận đơn.', stale: false };
    // 400, 409, 429: máy chủ đã viết thông báo cho khách.
    if (res.status < 500 && typeof body.message === 'string') return { ok: false, message: body.message, stale: res.status === 409, ...(typeof body.code === 'string' ? { code: body.code } : {}), ...(body.issues?.some?.((i: { message?: unknown }) => i.message === 'CUSTOMER_LIMIT') ? { usedUp: true } : {}) };
    return failed;
  } catch {
    return failed;
  }
}

export async function submitOrder(apiUrl: string, merchantId: string, input: OrderInput, fetchFn: typeof fetch = fetch): Promise<SubmitResult> {
  const r = await post(`${base(apiUrl)}?merchantId=${encodeURIComponent(merchantId)}`, input, (b) => OrderReceipt.safeParse(b).data, OFFLINE, fetchFn);
  return r.ok ? { ok: true, receipt: r.value } : r;
}

export type QuoteResult = { ok: true; quote: OrderQuote } | Failure;

/** Hỏi máy chủ số tiền phải trả: Mini App không tự tính phí giao. */
export async function loadQuote(apiUrl: string, merchantId: string, input: QuoteInput, fetchFn: typeof fetch = fetch): Promise<QuoteResult> {
  const r = await post(
    `${base(apiUrl)}/quote?merchantId=${encodeURIComponent(merchantId)}`,
    input,
    (b) => OrderQuote.safeParse(b).data,
    'Chưa tính được tiền. Kiểm tra mạng rồi bấm Thử lại.',
    fetchFn,
  );
  return r.ok ? { ok: true, quote: r.value } : r;
}

/**
 * Cách trả tiền khách chọn được, luôn có trả khi nhận; cổng bản này chưa biết thì bỏ qua.
 * `undefined` là hỏi không được, khác với cửa hàng chỉ nhận trả khi nhận: màn Đặt hàng phải báo (S485).
 */
export async function loadPaymentMethods(apiUrl: string, merchantId: string, fetchFn: typeof fetch = fetch): Promise<PaymentMethod[] | undefined> {
  try {
    const res = await fetchFn(`${apiUrl.replace(/\/$/, '')}/v1/public/payment-options?merchantId=${encodeURIComponent(merchantId)}`, {
      headers: { accept: 'application/json' },
    });
    if (!res.ok) return undefined;
    const body = (await res.json()) as { bankTransfer?: unknown; gateways?: unknown };
    if (typeof body.bankTransfer !== 'boolean') return undefined;
    const open = Array.isArray(body.gateways) ? body.gateways : [];
    return ['cod', ...GATEWAY_PROVIDERS.filter((g) => open.includes(g)), ...(body.bankTransfer ? (['bank'] as const) : [])];
  } catch {
    return undefined;
  }
}

/** Số tiền khách còn phải trả qua cổng; 0 khi đơn đã đủ tiền, đã đóng, chọn cách trả khác, hoặc cổng không dùng được ở nơi đang mở. */
export const gatewayDue = (o: Pick<OrderReceipt, 'paymentMethod' | 'status' | 'total' | 'paidAmount' | 'gatewayBlocked'>): number =>
  !o.gatewayBlocked && isGateway(o.paymentMethod) && o.status !== 'cancelled' && o.status !== 'done' ? Math.max(0, o.total - o.paidAmount) : 0;

export type PayResult = { ok: true; payment: GatewayPayment } | { ok: false; message: string };

/** Xin mã trả tiền cho đơn đã đặt. Gọi lại khi mã còn hạn thì nhận đúng mã đó. */
export async function requestPayment(apiUrl: string, merchantId: string, ref: string, fetchFn: typeof fetch = fetch): Promise<PayResult> {
  const r = await post(
    `${base(apiUrl)}/${encodeURIComponent(ref)}/payments?merchantId=${encodeURIComponent(merchantId)}`,
    {},
    (b) => GatewayPayment.safeParse(b).data,
    'Chưa tạo được mã trả tiền. Đơn của bạn đã được lưu, kiểm tra mạng rồi bấm Thử lại.',
    fetchFn,
  );
  return r.ok ? { ok: true, payment: r.value } : { ok: false, message: r.message };
}

export type TicketResult = { ok: true; ticket: ZaloCheckoutTicket } | { ok: false; message: string };

/** Xin tham số mở màn xác nhận đơn của Zalo. */
export async function requestZaloCheckout(apiUrl: string, merchantId: string, ref: string, fetchFn: typeof fetch = fetch): Promise<TicketResult> {
  const r = await post(
    `${base(apiUrl)}/${encodeURIComponent(ref)}/zalo-checkout?merchantId=${encodeURIComponent(merchantId)}`,
    {},
    (b) => ZaloCheckoutTicket.safeParse(b).data,
    'Chưa mở được màn xác nhận. Đơn của bạn đã được lưu, kiểm tra mạng rồi bấm lại.',
    fetchFn,
  );
  return r.ok ? { ok: true, ticket: r.value } : { ok: false, message: r.message };
}

/** Báo máy chủ mã đơn Zalo vừa tạo. Không gửi được cũng không sao: máy chủ còn cách khớp khác. */
export async function reportZaloOrder(apiUrl: string, merchantId: string, ref: string, orderId: string, fetchFn: typeof fetch = fetch): Promise<void> {
  await fetchFn(`${base(apiUrl)}/${encodeURIComponent(ref)}/zalo-checkout/opened?merchantId=${encodeURIComponent(merchantId)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ orderId }),
    keepalive: true,
  }).catch(() => undefined);
}

export type ReceiptResult = { ok: true; receipt: OrderReceipt } | { ok: false; reason: 'gone' | 'error' };

export async function loadReceipt(apiUrl: string, merchantId: string, ref: string, fetchFn: typeof fetch = fetch): Promise<ReceiptResult> {
  try {
    const res = await fetchFn(`${base(apiUrl)}/${encodeURIComponent(ref)}?merchantId=${encodeURIComponent(merchantId)}`, {
      headers: { accept: 'application/json' },
    });
    if (res.status === 404) return { ok: false, reason: 'gone' };
    if (!res.ok) return { ok: false, reason: 'error' };
    const parsed = OrderReceipt.safeParse(await res.json());
    return parsed.success ? { ok: true, receipt: parsed.data } : { ok: false, reason: 'error' };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/** Giữ clientRef đi cùng biên nhận để thao tác Checkout luôn dùng đúng mã của đơn. */
export async function loadOrderHistory(apiUrl: string, merchantId: string, refs: readonly string[], codOnly: boolean, fetchFn: typeof fetch = fetch) {
  const validRefs = refs.filter((ref) => OrderInput.shape.clientRef.safeParse(ref).success);
  const results = await Promise.all(validRefs.map(async (ref) => ({ ref, result: await loadReceipt(apiUrl, merchantId, ref, fetchFn) })));
  return {
    orders: results.flatMap(({ ref, result }) =>
      result.ok && (!codOnly || result.receipt.paymentMethod === 'cod') ? [{ ref, order: result.receipt }] : [],
    ),
    failed: results.some(({ result }) => !result.ok && result.reason === 'error'),
  };
}
