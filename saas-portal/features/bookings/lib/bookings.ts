/** Chữ và nút thao tác của trang Lịch hẹn. Mã thuần, có test. */
import { BOOKING_TRANSITIONS, RescheduleInput, ShopBookingInput, timeOf, vnDate, type BookingSettings, type BookingStatus, type ManageBooking } from '@saas/schema';
import type { Format } from '../../../lib/i18n/format';
import type { T } from '../../../lib/i18n/messages';

type BT = T<'bookings'>;

const started = (b: Pick<ManageBooking, 'startsAt'>, now: number) => Date.parse(b.startsAt) <= now;

/** "Hoàn thành" và "Khách không đến" chỉ hiện khi đã tới giờ hẹn (máy chủ cũng chặn). */
export function bookingActions(b: Pick<ManageBooking, 'status' | 'startsAt'>, t: BT, now = Date.now()) {
  return BOOKING_TRANSITIONS[b.status]
    .filter((next) => (next !== 'done' && next !== 'no_show') || started(b, now))
    .map((next) => ({ next, label: t(`action.${next as Exclude<BookingStatus, 'new'>}`), confirm: next === 'cancelled' || next === 'no_show' }));
}

const SOON_MS = 2 * 3600_000;

/** Nhãn nhắc trên lịch còn mở: sắp đến giờ (trong 2 giờ) thì gọi nhắc khách, đã qua giờ thì cần đóng lịch. */
export function timing(b: Pick<ManageBooking, 'status' | 'startsAt'>, now = Date.now()): 'soon' | 'past' | null {
  if (b.status !== 'new' && b.status !== 'confirmed') return null;
  if (started(b, now)) return 'past';
  return Date.parse(b.startsAt) - now <= SOON_MS ? 'soon' : null;
}

/** Đầu nhóm theo ngày: "Hôm nay" + thứ, ngày; ngày xa hơn thì thứ + ngày, khác năm thì thêm năm. */
export function dayGroup(iso: string, t: BT, f: Format, now = Date.now()): { key: string; label: string; sub: string } {
  const key = vnDate(new Date(iso));
  const today = vnDate(new Date(now));
  const days = Math.round((Date.parse(key) - Date.parse(today)) / 86_400_000);
  const weekday = f.weekday(iso);
  const date = f.dayMonth(key, key.slice(0, 4) !== today.slice(0, 4));
  const near = ({ [-1]: 'yesterday', 0: 'today', 1: 'tomorrow' } as const)[days as -1 | 0 | 1];
  return near ? { key, label: t(`near.${near}`), sub: `${weekday}, ${date}` } : { key, label: weekday, sub: date };
}

export const confirmQuestion = (b: Pick<ManageBooking, 'code'>, next: BookingStatus, t: BT) => t(next === 'no_show' ? 'ask.no_show' : 'ask.cancelled', { code: b.code });

export type BookingFilter = 'open' | 'overdue' | 'done' | 'no_show' | 'cancelled';
export const BOOKING_FILTERS: BookingFilter[] = ['open', 'overdue', 'done', 'no_show', 'cancelled'];

export const emptyBookings = (f: BookingFilter, t: BT) =>
  f === 'open' || f === 'overdue' ? t(`empty.${f}`) : t('empty.other', { filter: t(`filter.${f}`) });

/** Thứ Hai đứng đầu; giá trị theo Date.getDay (0 = Chủ nhật). */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const;

export interface ShopBookingFields {
  serviceId: string;
  date: string;
  time: string;
  staffId: string;
  name: string;
  phone: string;
  note: string;
}

export interface ShopBookingRef {
  key: string;
  clientRef: string;
}

/** Gửi lại đúng nội dung cũ (mất mạng giữa chừng) thì giữ mã để không sinh lịch đôi; sửa nội dung thì cấp mã mới. */
export function refFor(previous: ShopBookingRef | undefined, fields: ShopBookingFields, make: () => string): ShopBookingRef {
  const key = JSON.stringify(fields);
  return previous?.key === key ? previous : { key, clientRef: make() };
}

function shopBookingBody(f: ShopBookingFields, clientRef: string): ShopBookingInput {
  return {
    clientRef,
    serviceId: f.serviceId,
    date: f.date,
    time: f.time.slice(0, 5),
    ...(f.staffId ? { staffId: f.staffId } : {}),
    customer: { name: f.name, ...(f.phone.trim() ? { phone: f.phone.trim() } : {}) },
    ...(f.note.trim() ? { note: f.note.trim() } : {}),
  };
}

export function checkShopBooking(f: ShopBookingFields, clientRef: string): { body: ShopBookingInput } | { error: string } {
  const body = shopBookingBody(f, clientRef);
  const r = ShopBookingInput.safeParse(body);
  return r.success ? { body } : { error: r.error.issues[0]!.message };
}

const HINTED: ReadonlySet<string> = new Set(['serviceId', 'date', 'time', 'staffId', 'name', 'phone', 'note']);

export function shopBookingErrors(f: ShopBookingFields, t: BT, range?: { min: string; max: string }): Partial<Record<keyof ShopBookingFields, string>> {
  const errors: Partial<Record<keyof ShopBookingFields, string>> = {};
  const result = ShopBookingInput.safeParse(shopBookingBody(f, '00000000-0000-4000-8000-000000000000'));
  if (!result.success) for (const issue of result.error.issues) {
    const key = (issue.path[0] === 'customer' ? issue.path[1] : issue.path[0]) as keyof ShopBookingFields;
    if (HINTED.has(key)) errors[key] = t(`hint.${key}`);
  }
  if (!errors.date && range && (f.date < range.min || f.date > range.max)) {
    const display = (value: string) => value.split('-').reverse().join('/');
    errors.date = t('dateRange', { from: display(range.min), to: display(range.max) });
  }
  return errors;
}

/** Khoảng ngày máy chủ nhận khi shop tự thêm lịch (xem BookingsService.add). */
export const shopDateRange = (now: Date) => ({ min: vnDate(new Date(now.getTime() - 86_400_000)), max: vnDate(new Date(now.getTime() + 365 * 86_400_000)) });

/** Ngày và giờ Việt Nam của một thời điểm, để điền sẵn form đổi giờ. */
export function vnParts(iso: string) {
  const at = new Date(iso);
  return { date: vnDate(at), time: timeOf((at.getUTCHours() * 60 + at.getUTCMinutes() + 7 * 60) % 1440) };
}

export const canReschedule = (b: Pick<ManageBooking, 'status'>) => b.status === 'new' || b.status === 'confirmed';

export function checkReschedule(f: { date: string; time: string; staffId: string }, previous: Pick<ManageBooking, 'startsAt' | 'staffId'>, t: BT): { body: RescheduleInput } | { error: string } {
  const body: RescheduleInput = { date: f.date, time: f.time.slice(0, 5), ...(f.staffId ? { staffId: f.staffId } : {}), previousStartsAt: previous.startsAt, previousStaffId: previous.staffId ?? null };
  const r = RescheduleInput.safeParse(body);
  return r.success ? { body } : { error: t('moveMissing') };
}

/** Câu nhắc sau khi đổi: khách đặt trong Mini App tự thấy giờ mới khi mở lại, nhưng không được báo. */
export const rescheduledNotice = (b: Pick<ManageBooking, 'code' | 'startsAt' | 'source'>, t: BT, f: Format) =>
  t(b.source === 'online' ? 'movedOnline' : 'movedShop', { code: b.code, at: f.bookingTime(b.startsAt) });

export const DEFAULT_BOOKING_SETTINGS: BookingSettings = {
  enabled: true,
  openDays: [0, 1, 2, 3, 4, 5, 6],
  openTime: '09:00',
  closeTime: '19:00',
  stepMinutes: 30,
  leadMinutes: 60,
  maxDaysAhead: 14,
  capacity: 1,
  reminderMinutes: 120,
  staff: [],
};
