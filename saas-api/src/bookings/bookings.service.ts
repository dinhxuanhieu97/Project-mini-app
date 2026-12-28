import { requireFeature, shopFeatures } from '../common/features';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  BOOKING_STATUS_LABELS,
  BOOKING_TRANSITIONS,
  BookingInput,
  BookingSettingsInput,
  BookingStatus,
  RescheduleInput,
  ShopBookingInput,
  minutesOf,
  timeOf,
  vnInstant,
  type BookingOptions,
  type BookingReceipt,
  type BookingSettings,
  type BookingSlots,
  type BookingPage, BookingSummary,
  type ManageBooking,
} from '@saas/schema';
import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import type { z } from 'zod';
import { enqueueBookingAlert, lockBookings, retireBookingReminder, syncBookingReminders } from '../alerts/enqueue';
import { ApiError, badRequest, notFound } from '../common/errors';
import { limitOffset, pageAt, readPaging } from '../common/paging';
import { IpLimiter } from '../common/ip-limiter';
import { SHOWN, assertLive } from '../content/content.service';
import { customerFor } from '../customers/link';
import { DbService } from '../db/db.service';
import { newCode } from '../orders/code';
import { BOOKING_LIMITS } from '../tokens';
import { findSeat, freeSlots, openDates, type Busy } from './slots';

export interface BookingLimits {
  perIp: number;
  ipWindowSeconds: number;
  /** Số lịch chưa diễn ra tối đa của một số điện thoại ở một shop. */
  upcomingPerPhone: number;
  now?: () => Date;
}

/** Dịch vụ chưa khai thời lượng thì giữ chỗ một giờ. */
const DEFAULT_DURATION = 60;

/** Shop được ghi lại lịch lùi tối đa một ngày (khách vừa đến) và đặt trước tối đa một năm. */
const SHOP_PAST_MS = 86_400_000;
const SHOP_AHEAD_MS = 365 * 86_400_000;

function assertShopWindow(start: Date, now: Date) {
  if (start.getTime() < now.getTime() - SHOP_PAST_MS || start.getTime() > now.getTime() + SHOP_AHEAD_MS) {
    throw badRequest('Thông tin lịch hẹn chưa đúng', [{ path: ['date'], message: 'Chỉ nhận ngày từ 1 ngày trước đến 1 năm sau' }]);
  }
}

function assertActiveStaff(staff: Staff[], id: string | undefined) {
  if (id && !staff.some((m) => m.id === id)) {
    throw badRequest('Thông tin lịch hẹn chưa đúng', [{ path: ['staffId'], message: 'Nhân viên không tồn tại hoặc đã nghỉ' }]);
  }
}

const staffTaken = (wanted: string | undefined) =>
  conflict('SLOT_TAKEN', wanted ? 'Nhân viên này đã có lịch trong khoảng giờ đó. Chọn giờ hoặc người khác.' : 'Khoảng giờ này đã kín. Chọn giờ khác.');

const tooMany = () => new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_BOOKINGS', 'Bạn đặt quá nhiều lịch. Gọi cửa hàng nếu cần thêm.');
const conflict = (code: string, message: string) => new ApiError(HttpStatus.CONFLICT, code, message);
const slotTaken = () => conflict('SLOT_TAKEN', 'Giờ này vừa hết chỗ. Chọn giờ khác rồi đặt lại.');
const unavailable = () => conflict('BOOKING_UNAVAILABLE', 'Cửa hàng chưa nhận đặt lịch online.');

const issues = (e: z.ZodError) => e.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p !== 'symbol'), message: i.message }));

type Staff = BookingSettings['staff'][number];

async function readSettings(c: PoolClient): Promise<BookingSettings | null> {
  const r = (await c.query('SELECT * FROM booking_settings')).rows[0];
  if (!r) return null;
  const staff = await c.query<Staff>('SELECT id, name, active FROM booking_staff ORDER BY position, id');
  return {
    enabled: r.enabled,
    openDays: r.open_days,
    openTime: timeOf(r.open_minute),
    closeTime: timeOf(r.close_minute),
    stepMinutes: r.step_minutes,
    leadMinutes: r.lead_minutes,
    maxDaysAhead: r.max_days_ahead,
    capacity: r.capacity,
    reminderMinutes: r.reminder_minutes,
    staff: staff.rows,
  };
}

function receipt(r: any): BookingReceipt {
  return {
    code: r.code,
    status: r.status,
    serviceName: r.service_name,
    price: Number(r.price),
    durationMin: r.duration_min,
    startsAt: new Date(r.starts_at).toISOString(),
    ...(r.staff_name ? { staffName: r.staff_name } : {}),
    ...(r.rescheduled_at ? { rescheduled: true as const } : {}),
    createdAt: new Date(r.created_at).toISOString(),
  };
}

const manageView = (r: any): ManageBooking => ({
  id: r.id,
  ...receipt(r),
  source: r.source,
  ...(r.staff_id ? { staffId: r.staff_id } : {}),
  customer: { name: r.customer_name, ...(r.customer_phone ? { phone: r.customer_phone } : {}) },
  ...(r.note ? { note: r.note } : {}),
});

async function findService(c: PoolClient, serviceId: string) {
  const r = await c.query(`SELECT i.title, i.data FROM content_items i WHERE i.id = $1 AND i.kind = 'service' AND ${SHOWN}`, [serviceId]);
  const s = r.rows[0];
  if (!s) throw conflict('SERVICE_UNAVAILABLE', 'Dịch vụ này không còn nhận đặt.');
  return { name: s.title as string, price: s.data.price as number, durationMin: (s.data.durationMin as number | undefined) ?? DEFAULT_DURATION };
}

/** Lịch đang giữ chỗ (chờ xác nhận hoặc đã xác nhận) chạm vào khoảng [from, to). */
async function busyBetween(c: PoolClient, from: Date, to: Date, exceptId?: string): Promise<Busy[]> {
  const r = await c.query("SELECT starts_at, ends_at, staff_id FROM bookings WHERE status IN ('new', 'confirmed') AND starts_at < $2 AND ends_at > $1 AND id IS DISTINCT FROM $3", [from, to, exceptId ?? null]);
  return r.rows.map((b) => ({ start: new Date(b.starts_at).getTime(), end: new Date(b.ends_at).getTime(), staffId: b.staff_id }));
}

function busyOn(c: PoolClient, date: string) {
  const from = vnInstant(date, '00:00');
  return busyBetween(c, from, new Date(from.getTime() + 86_400_000));
}

interface NewBooking {
  clientRef: string;
  source: 'online' | 'shop';
  status: 'new' | 'confirmed';
  serviceId: string;
  service: Awaited<ReturnType<typeof findService>>;
  staff: { id: string; name: string } | undefined;
  start: Date;
  customer: { name: string; phone?: string };
  note?: string;
  now: Date;
}

async function insertBooking(c: PoolClient, merchantId: string, b: NewBooking): Promise<string> {
  const id = uuidv7();
  // Khách gọi điện hoặc đến trực tiếp có thể không cho số: không biết là ai nên không gắn vào khách nào.
  const customerId = b.customer.phone ? await customerFor(c, merchantId, { name: b.customer.name, phone: b.customer.phone }, b.source === 'shop') : null;
  await c.query(
    `INSERT INTO bookings (id, merchant_id, code, client_ref, source, status, service_id, service_name, price, duration_min, staff_id, staff_name, starts_at, ends_at, customer_name, customer_phone, note, created_at, updated_at, customer_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $18, $19)`,
    [id, merchantId, newCode('LH'), b.clientRef, b.source, b.status, b.serviceId, b.service.name, b.service.price, b.service.durationMin, b.staff?.id ?? null, b.staff?.name ?? null, b.start, new Date(b.start.getTime() + b.service.durationMin * 60_000), b.customer.name, b.customer.phone ?? null, b.note || null, b.now, customerId],
  );
  return id;
}

/** Lịch mới nhất của một khách, cho trang chi tiết khách hàng. */
export async function bookingsOfCustomer(c: PoolClient, customerId: string, limit: number): Promise<ManageBooking[]> {
  const r = await c.query('SELECT * FROM bookings WHERE customer_id = $1 ORDER BY starts_at DESC, id DESC LIMIT $2', [customerId, limit]);
  return r.rows.map(manageView);
}

/** Xếp thư nhắc cho lịch đã xác nhận, nếu mốc nhắc còn ở phía trước. */
async function queueReminder(c: PoolClient, merchantId: string, bookingId: string, starts: Date, now: Date) {
  const minutes: number = (await c.query('SELECT reminder_minutes FROM booking_settings')).rows[0]?.reminder_minutes ?? 0;
  const due = new Date(starts.getTime() - minutes * 60_000);
  if (minutes > 0 && due > now) await enqueueBookingAlert(c, merchantId, 'booking_reminder', bookingId, now, due);
}

@Injectable()
export class BookingsService {
  private readonly limiter: IpLimiter;

  constructor(
    private readonly db: DbService,
    @Inject(BOOKING_LIMITS) private readonly opts: BookingLimits,
  ) {
    this.limiter = new IpLimiter(opts.perIp, opts.ipWindowSeconds, tooMany);
  }

  private now() {
    return this.opts.now?.() ?? new Date();
  }

  settings(merchantId: string): Promise<{ settings: BookingSettings | null }> {
    return this.db.withMerchant(merchantId, async (c) => ({ settings: await readSettings(c) }));
  }

  save(merchantId: string, body: unknown): Promise<{ settings: BookingSettings }> {
    const parsed = BookingSettingsInput.safeParse(body);
    if (!parsed.success) throw badRequest('Cài đặt đặt lịch chưa đúng', issues(parsed.error));
    const d = parsed.data;
    return this.db.withMerchant(merchantId, async (c) => {
      await lockBookings(c, merchantId);
      await c.query(
        `INSERT INTO booking_settings (merchant_id, enabled, open_days, open_minute, close_minute, step_minutes, lead_minutes, max_days_ahead, capacity, reminder_minutes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (merchant_id) DO UPDATE SET enabled = EXCLUDED.enabled, open_days = EXCLUDED.open_days, open_minute = EXCLUDED.open_minute,
           close_minute = EXCLUDED.close_minute, step_minutes = EXCLUDED.step_minutes, lead_minutes = EXCLUDED.lead_minutes,
           max_days_ahead = EXCLUDED.max_days_ahead, capacity = EXCLUDED.capacity, reminder_minutes = EXCLUDED.reminder_minutes, updated_at = now()`,
        [merchantId, d.enabled, [...d.openDays].sort(), minutesOf(d.openTime), minutesOf(d.closeTime), d.stepMinutes, d.leadMinutes, d.maxDaysAhead, d.capacity, d.reminderMinutes],
      );
      // Nhân viên không có trong danh sách gửi lên thì tắt (lịch cũ vẫn giữ tên).
      await c.query('UPDATE booking_staff SET active = false WHERE NOT (id = ANY($1::uuid[]))', [d.staff.flatMap((s) => (s.id ? [s.id] : []))]);
      for (const [n, s] of d.staff.entries()) {
        if (!s.id) {
          await c.query('INSERT INTO booking_staff (id, merchant_id, name, active, position) VALUES ($1, $2, $3, $4, $5)', [uuidv7(), merchantId, s.name, s.active, n]);
          continue;
        }
        const r = await c.query('UPDATE booking_staff SET name = $2, active = $3, position = $4 WHERE id = $1', [s.id, s.name, s.active, n]);
        if (!r.rowCount) throw badRequest('Cài đặt đặt lịch chưa đúng', [{ path: ['staff', n, 'id'], message: 'Nhân viên không tồn tại' }]);
      }
      await syncBookingReminders(c, merchantId, this.now());
      return { settings: (await readSettings(c))! };
    });
  }

  options(merchantId: string): Promise<BookingOptions> {
    return this.db.withMerchant(merchantId, async (c) => {
      await assertLive(c, merchantId);
      const s = await readSettings(c);
      if (!s?.enabled || !(await shopFeatures(c)).bookings) return { enabled: false, dates: [], staff: [] };
      return { enabled: true, dates: openDates(s, this.now()), staff: s.staff.filter((m) => m.active).map(({ id, name }) => ({ id, name })) };
    });
  }

  slots(merchantId: string, serviceId: string, date: string, staffId?: string): Promise<BookingSlots> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw badRequest('Ngày không hợp lệ');
    return this.db.withMerchant(merchantId, async (c) => {
      await assertLive(c, merchantId);
      const s = await readSettings(c);
      if (!s?.enabled) throw unavailable();
      const service = await findService(c, serviceId);
      if (!openDates(s, this.now()).includes(date)) return { slots: [] };
      const staff = s.staff.filter((m) => m.active).map((m) => m.id);
      return { slots: freeSlots(s, date, service.durationMin, staff, await busyOn(c, date), this.now(), staffId) };
    });
  }

  private async byRef(c: PoolClient, clientRef: string) {
    const r = await c.query('SELECT * FROM bookings WHERE client_ref = $1', [clientRef]);
    return r.rows[0] ? receipt(r.rows[0]) : undefined;
  }

  place(merchantId: string, ip: string, body: unknown): Promise<BookingReceipt> {
    this.limiter.hit(ip);
    const parsed = BookingInput.safeParse(body);
    if (!parsed.success) throw badRequest('Thông tin đặt lịch chưa đúng', issues(parsed.error));
    const b = parsed.data;
    return this.db.withMerchant(merchantId, async (c) => {
      await assertLive(c, merchantId);
      // Một shop đặt lần lượt: hai khách bấm cùng lúc không cùng lấy một chỗ.
      await lockBookings(c, merchantId);
      const existing = await this.byRef(c, b.clientRef);
      if (existing) return existing;
      await requireFeature(c, 'bookings');
      const s = await readSettings(c);
      if (!s?.enabled) throw unavailable();
      const now = this.now();
      const service = await findService(c, b.serviceId);

      // Lịch shop tự thêm không tính vào hạn mức đặt online của khách.
      const upcoming = await c.query("SELECT count(*)::int AS n FROM bookings WHERE customer_phone = $1 AND source = 'online' AND status IN ('new', 'confirmed') AND starts_at > $2", [b.customer.phone, now]);
      if (upcoming.rows[0].n >= this.opts.upcomingPerPhone) throw tooMany();

      const staff = s.staff.filter((m) => m.active);
      const ids = staff.map((m) => m.id);
      const busy = await busyOn(c, b.date);
      if (!freeSlots(s, b.date, service.durationMin, ids, busy, now, b.staffId).includes(b.time)) throw slotTaken();
      const start = vnInstant(b.date, b.time);
      const end = new Date(start.getTime() + service.durationMin * 60_000);
      const seat = findSeat(start.getTime(), end.getTime(), ids, s.capacity, busy, b.staffId);
      if (!seat) throw slotTaken();

      const id = await insertBooking(c, merchantId, { clientRef: b.clientRef, source: 'online', status: 'new', serviceId: b.serviceId, service, staff: staff.find((m) => m.id === seat.staffId), start, customer: b.customer, note: b.note, now });
      await enqueueBookingAlert(c, merchantId, 'booking_new', id, now);
      return (await this.byRef(c, b.clientRef))!;
    });
  }

  /**
   * Shop tự thêm lịch: vào thẳng "Đã xác nhận", không bị giới hạn giờ mở cửa, bước giờ hay thời
   * gian đặt trước, dùng được cả khi chưa bật đặt online. Vẫn không cho trùng chỗ.
   */
  add(merchantId: string, body: unknown): Promise<ManageBooking> {
    const parsed = ShopBookingInput.safeParse(body);
    if (!parsed.success) throw badRequest('Thông tin lịch hẹn chưa đúng', issues(parsed.error));
    const b = parsed.data;
    return this.db.withMerchant(merchantId, async (c) => {
      await lockBookings(c, merchantId);
      const byRef = async () => (await c.query('SELECT * FROM bookings WHERE client_ref = $1', [b.clientRef])).rows[0];
      const existing = await byRef();
      if (existing) return manageView(existing);
      const now = this.now();
      const start = vnInstant(b.date, b.time);
      assertShopWindow(start, now);
      const s = await readSettings(c);
      const service = await findService(c, b.serviceId);
      const staff = s?.staff.filter((m) => m.active) ?? [];
      assertActiveStaff(staff, b.staffId);
      const end = new Date(start.getTime() + service.durationMin * 60_000);
      const seat = findSeat(start.getTime(), end.getTime(), staff.map((m) => m.id), s?.capacity ?? 1, await busyBetween(c, start, end), b.staffId);
      if (!seat) throw staffTaken(b.staffId);
      const id = await insertBooking(c, merchantId, { clientRef: b.clientRef, source: 'shop', status: 'confirmed', serviceId: b.serviceId, service, staff: staff.find((m) => m.id === seat.staffId), start, customer: b.customer, note: b.note, now });
      await queueReminder(c, merchantId, id, start, now);
      return manageView(await byRef());
    });
  }

  /**
   * Shop đổi giờ hoặc nhân viên của một lịch còn mở. Giữ nguyên mã, trạng thái, dịch vụ và thời
   * lượng; theo cùng quy tắc giờ với lịch shop tự thêm.
   */
  reschedule(merchantId: string, id: string, body: unknown): Promise<ManageBooking> {
    const parsed = RescheduleInput.safeParse(body);
    if (!parsed.success) throw badRequest('Thông tin đổi giờ chưa đúng', issues(parsed.error));
    const d = parsed.data;
    return this.db.withMerchant(merchantId, async (c) => {
      await lockBookings(c, merchantId);
      const found = (await c.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!found) throw notFound('Không tìm thấy lịch hẹn');
      const status = found.status as BookingStatus;
      if (status !== 'new' && status !== 'confirmed') throw conflict('BOOKING_CLOSED', `Lịch đang ở trạng thái "${BOOKING_STATUS_LABELS[status]}", không đổi giờ được.`);

      const start = vnInstant(d.date, d.time);
      const current = new Date(found.starts_at);
      const moved = start.getTime() !== current.getTime();
      // Gửi lại đúng yêu cầu đã áp dụng (mất mạng giữa chừng) thì trả lịch hiện tại.
      if (!moved && (!d.staffId || d.staffId === found.staff_id)) return manageView(found);
      if (new Date(d.previousStartsAt).getTime() !== current.getTime() || d.previousStaffId !== found.staff_id) {
        throw conflict('BOOKING_CHANGED', 'Lịch này vừa được người khác đổi. Đóng phần đổi giờ, xem lại lịch rồi thử lại.');
      }
      const now = this.now();
      if (moved) assertShopWindow(start, now);

      const s = await readSettings(c);
      const staff = s?.staff.filter((m) => m.active) ?? [];
      assertActiveStaff(staff, d.staffId);
      const ids = staff.map((m) => m.id);
      const end = new Date(start.getTime() + found.duration_min * 60_000);
      const others = await busyBetween(c, start, end, id);
      const seatFor = (wanted?: string) => findSeat(start.getTime(), end.getTime(), ids, s?.capacity ?? 1, others, wanted);
      const seat = d.staffId ? seatFor(d.staffId) : ((ids.includes(found.staff_id) ? seatFor(found.staff_id) : null) ?? seatFor());
      if (!seat) throw staffTaken(d.staffId);

      await c.query('UPDATE bookings SET starts_at = $2, ends_at = $3, staff_id = $4, staff_name = $5, rescheduled_at = CASE WHEN $6 THEN $7::timestamptz ELSE rescheduled_at END, updated_at = $7 WHERE id = $1', [
        id, start, end, seat.staffId, staff.find((m) => m.id === seat.staffId)?.name ?? null, moved, now,
      ]);
      if (moved) {
        await retireBookingReminder(c, id, now);
        if (status === 'confirmed') await queueReminder(c, merchantId, id, start, now);
      }
      return manageView((await c.query('SELECT * FROM bookings WHERE id = $1', [id])).rows[0]);
    });
  }

  receiptByRef(merchantId: string, clientRef: string): Promise<BookingReceipt> {
    return this.db.withMerchant(merchantId, async (c) => {
      await assertLive(c, merchantId);
      const found = await this.byRef(c, clientRef);
      if (!found) throw notFound('Không tìm thấy lịch hẹn');
      return found;
    });
  }

  /**
   * `open`: còn chờ và chưa hết giờ, gần nhất lên đầu. `overdue`: còn chờ mà đã hết giờ. Tách hai mục để lịch cũ
   * chưa đóng không che lịch sắp tới (S349). `overdue` và trạng thái đã đóng: mới nhất lên đầu.
   */
  list(merchantId: string, filter = 'open', query: unknown = {}): Promise<BookingPage> {
    const closed = ['done', 'no_show', 'cancelled'];
    if (filter !== 'open' && filter !== 'overdue' && !closed.includes(filter)) throw badRequest('Bộ lọc không hợp lệ');
    const wanted = readPaging(query);
    return this.db.withMerchant(merchantId, async (c) => {
      const now = this.now();
      const active = "status IN ('new', 'confirmed')";
      const [where, value] = filter === 'open' ? [`${active} AND ends_at >= $1`, now] : filter === 'overdue' ? [`${active} AND ends_at < $1`, now] : ['status = $1', filter];
      // Kèm mã khi sắp: nhiều lịch cùng giờ không bị sót hay lặp giữa hai trang.
      const order = filter === 'open' ? 'starts_at, id' : 'starts_at DESC, id DESC';
      const count = await c.query<{ n: number }>(`SELECT count(*)::int AS n FROM bookings WHERE ${where}`, [value]);
      const at = pageAt(wanted, count.rows[0]!.n);
      const { rows } = await c.query(`SELECT * FROM bookings WHERE ${where} ORDER BY ${order} LIMIT $2 OFFSET $3`, [value, ...limitOffset(at)]);
      const overdue = await c.query(`SELECT count(*)::int AS n FROM bookings WHERE ${active} AND ends_at < $1`, [now]);
      return { items: rows.map(manageView), overdueCount: overdue.rows[0].n as number, ...at };
    });
  }

  summary(merchantId: string): Promise<BookingSummary> {
    return this.db.withMerchant(merchantId, async (c) => {
      const count = await c.query("SELECT count(*)::int AS n FROM bookings WHERE status = 'new'");
      // Chỉ lịch khách đặt mới cần báo; lịch shop tự thêm không được che mất lịch khách vừa đặt.
      const l = (await c.query("SELECT * FROM bookings WHERE source = 'online' ORDER BY id DESC LIMIT 1")).rows[0];
      return {
        newCount: count.rows[0].n as number,
        ...(l ? { latest: { id: l.id, code: l.code, serviceName: l.service_name, startsAt: new Date(l.starts_at).toISOString(), status: l.status } } : {}),
      };
    });
  }

  setStatus(merchantId: string, id: string, body: unknown): Promise<ManageBooking> {
    const next = BookingStatus.safeParse((body as { status?: unknown } | null)?.status);
    if (!next.success) throw badRequest('Trạng thái không hợp lệ');
    return this.db.withMerchant(merchantId, async (c) => {
      await lockBookings(c, merchantId);
      const found = (await c.query('SELECT status, starts_at FROM bookings WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!found) throw notFound('Không tìm thấy lịch hẹn');
      const from = found.status as BookingStatus;
      if (!BOOKING_TRANSITIONS[from].includes(next.data)) {
        throw conflict('INVALID_TRANSITION', `Lịch đang ở trạng thái "${BOOKING_STATUS_LABELS[from]}", không chuyển được sang "${BOOKING_STATUS_LABELS[next.data]}". Tải lại để xem trạng thái mới nhất.`);
      }
      const now = this.now();
      const starts = new Date(found.starts_at);
      if ((next.data === 'done' || next.data === 'no_show') && starts > now) {
        throw conflict('TOO_EARLY', 'Chưa đến giờ hẹn. Nếu khách báo không đến, hãy hủy lịch.');
      }
      await c.query('UPDATE bookings SET status = $2, updated_at = $3 WHERE id = $1', [id, next.data, now]);
      if (next.data === 'confirmed') await queueReminder(c, merchantId, id, starts, now);
      return manageView((await c.query('SELECT * FROM bookings WHERE id = $1', [id])).rows[0]);
    });
  }
}
