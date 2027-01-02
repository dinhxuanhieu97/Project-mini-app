/** Đặt lịch qua Public API. */
import { BookingCustomer, BookingOptions, BookingReceipt, BookingSlots, type BookingInput } from '@saas/schema';
import { BOOKING_COPY as COPY } from './shop-copy';

export interface BookingForm {
  name: string;
  phone: string;
  note: string;
}
export type BookingErrors = Partial<Record<'name' | 'phone', string>>;

export function checkBooking({ name, phone }: BookingForm): BookingErrors {
  const r = BookingCustomer.safeParse({ name, phone });
  if (r.success) return {};
  const out: BookingErrors = {};
  for (const i of r.error.issues) out[i.path[0] as keyof BookingErrors] ??= i.message;
  return out;
}

/** Ngày YYYY-MM-DD thành nhãn nút chọn, ví dụ { weekday: 'T3', day: '02/03' }. */
export function dayLabel(date: string) {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return { weekday: d === 0 ? 'CN' : `T${d + 1}`, day: `${date.slice(8, 10)}/${date.slice(5, 7)}` };
}

export const bookingTime = (iso: string) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', weekday: 'short', day: '2-digit', month: '2-digit' }).format(new Date(iso));

const url = (apiUrl: string, path: string, query: Record<string, string>) => `${apiUrl.replace(/\/$/, '')}/v1/public/${path}?${new URLSearchParams(query)}`;
const accept = { headers: { accept: 'application/json' } };

type LoadResult<T> = { ok: true; data: T } | { ok: false; message: string };

async function load<T>(endpoint: string, parse: (body: unknown) => T, fallback: string, fetchFn: typeof fetch): Promise<LoadResult<T>> {
  try {
    const res = await fetchFn(endpoint, accept);
    if (res.ok) return { ok: true, data: parse(await res.json()) };
    if (res.status === 404) return { ok: false, message: COPY.suspended };
    if (res.status >= 400 && res.status < 500) {
      const body = await res.json();
      if (typeof body?.message === 'string' && body.message.trim()) return { ok: false, message: body.message };
    }
  } catch {
    // Mất mạng hoặc dữ liệu không đọc được.
  }
  return { ok: false, message: fallback };
}

export function loadBookingOptions(apiUrl: string, merchantId: string, fetchFn: typeof fetch = fetch) {
  return load(url(apiUrl, 'booking-options', { merchantId }), (body) => BookingOptions.parse(body), COPY.loadError, fetchFn);
}

export function loadSlots(apiUrl: string, query: { merchantId: string; serviceId: string; date: string; staffId?: string }, fetchFn: typeof fetch = fetch) {
  const { staffId, ...rest } = query;
  return load(url(apiUrl, 'booking-slots', { ...rest, ...(staffId ? { staffId } : {}) }), (body) => BookingSlots.parse(body).slots, COPY.slotsError, fetchFn);
}

export type BookResult =
  | { ok: true; receipt: BookingReceipt }
  /** `stale`: giờ hoặc cài đặt đã đổi, cần hỏi lại giờ trống. */
  | { ok: false; message: string; stale: boolean };

const OFFLINE = 'Chưa gửi được lịch hẹn. Kiểm tra mạng rồi bấm Đặt lịch lại, lịch sẽ không bị tạo trùng.';

export async function submitBooking(apiUrl: string, merchantId: string, input: BookingInput, fetchFn: typeof fetch = fetch): Promise<BookResult> {
  try {
    const res = await fetchFn(url(apiUrl, 'bookings', { merchantId }), {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(input),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      const parsed = BookingReceipt.safeParse(body);
      return parsed.success ? { ok: true, receipt: parsed.data } : { ok: false, message: OFFLINE, stale: false };
    }
    if (res.status === 404) return { ok: false, message: COPY.suspended, stale: false };
    if (res.status < 500 && typeof body.message === 'string') return { ok: false, message: body.message, stale: res.status === 409 };
    return { ok: false, message: OFFLINE, stale: false };
  } catch {
    return { ok: false, message: OFFLINE, stale: false };
  }
}

/** null = máy chủ không còn lịch này; undefined = chưa tải được. */
export async function loadBooking(apiUrl: string, merchantId: string, ref: string, fetchFn: typeof fetch = fetch): Promise<BookingReceipt | null | undefined> {
  try {
    const res = await fetchFn(url(apiUrl, `bookings/${encodeURIComponent(ref)}`, { merchantId }), accept);
    if (res.status === 404) return null;
    return res.ok ? BookingReceipt.parse(await res.json()) : undefined;
  } catch {
    return undefined;
  }
}
