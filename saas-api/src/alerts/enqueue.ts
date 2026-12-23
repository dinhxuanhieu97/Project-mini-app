import type { PoolClient } from 'pg';
import { v7 as uuidv7 } from 'uuid';

export type OrderAlertType = 'order_new' | 'order_paid';
export type BookingAlertType = 'booking_new' | 'booking_reminder';
export type AlertType = OrderAlertType | BookingAlertType | 'feedback_new' | 'payment_review';

/** Cột bật/tắt tương ứng trong alert_settings. */
export const ALERT_FLAGS = { order_new: 'on_new_order', order_paid: 'on_paid', booking_new: 'on_booking', booking_reminder: 'on_booking', feedback_new: 'on_feedback', payment_review: 'on_paid' } as const;

async function insert(c: PoolClient, merchantId: string, type: AlertType, target: 'order_id' | 'booking_id' | 'feedback_id' | 'payment_id', targetId: string, now: Date, dueAt?: Date) {
  await c.query(
    `INSERT INTO alert_events (id, merchant_id, type, ${target}, created_at, due_at, next_attempt_at)
     SELECT $1::uuid, $2::uuid, $3::text, $4::uuid, $5::timestamptz, $6::timestamptz, $7::timestamptz
     WHERE EXISTS (SELECT 1 FROM alert_settings WHERE enabled AND ${ALERT_FLAGS[type]})
     ON CONFLICT DO NOTHING`,
    [uuidv7(), merchantId, type, targetId, now, dueAt ?? now, dueAt ?? null],
  );
}

/**
 * Ghi sự kiện báo shop trong cùng transaction với nghiệp vụ; chỉ ghi khi shop đã bật loại báo này,
 * nên tắt báo không để dồn hàng đợi. Mỗi đơn (hoặc lịch hẹn) mỗi loại một lần.
 */
export const enqueueAlert = (c: PoolClient, merchantId: string, type: OrderAlertType, orderId: string, now = new Date()) =>
  insert(c, merchantId, type, 'order_id', orderId, now);

export const enqueueFeedbackAlert = (c: PoolClient, merchantId: string, feedbackId: string, now = new Date()) =>
  insert(c, merchantId, 'feedback_new', 'feedback_id', feedbackId, now);

/** Khoản tiền cần người kiểm tra; mỗi khoản một thư. */
export const enqueuePaymentAlert = (c: PoolClient, merchantId: string, paymentId: string, now = new Date()) =>
  insert(c, merchantId, 'payment_review', 'payment_id', paymentId, now);

/** Khép thư nhắc đang chờ của một lịch (giờ hẹn đã đổi). */
export const retireBookingReminder = (c: PoolClient, bookingId: string, now: Date) =>
  c.query("UPDATE alert_events SET processed_at = $2, next_attempt_at = NULL, last_error = 'Đã đổi giờ hẹn.' WHERE booking_id = $1 AND type = 'booking_reminder' AND processed_at IS NULL", [bookingId, now]);

/** `dueAt` để trống = gửi ngay. */
export const enqueueBookingAlert = (c: PoolClient, merchantId: string, type: BookingAlertType, bookingId: string, now: Date, dueAt?: Date) =>
  insert(c, merchantId, type, 'booking_id', bookingId, now, dueAt);

/**
 * Mọi thao tác đổi lịch hẹn hoặc thư nhắc của một shop đi lần lượt, để không có lịch vừa xác nhận
 * bị xếp thư nhắc theo cài đặt cũ.
 */
export const lockBookings = (c: PoolClient, merchantId: string) => c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`booking:${merchantId}`]);

/**
 * Xếp lại thư nhắc cho mọi lịch đã xác nhận sắp tới theo cài đặt hiện tại (gọi sau khi lưu cài đặt
 * đặt lịch hoặc email). Người gọi giữ `lockBookings`.
 *
 * Thư đang chờ đúng mốc thì giữ nguyên. Mốc mới đã trôi qua thì không gửi bù, và thư đang chờ theo
 * mốc cũ vẫn giữ để shop còn được nhắc. Thư gửi thành công chỉ tính cho lần đặt giờ hiện tại. Tắt nhắc (0 phút) thì khép hết thư đang chờ.
 */
export async function syncBookingReminders(c: PoolClient, merchantId: string, now: Date) {
  const minutes: number = (await c.query('SELECT reminder_minutes FROM booking_settings')).rows[0]?.reminder_minutes ?? 0;
  const lead = `${minutes} minutes`;
  await c.query(
    `UPDATE alert_events e SET processed_at = $1, next_attempt_at = NULL, last_error = 'Đã xếp lại thư nhắc.'
     FROM bookings b
     WHERE b.id = e.booking_id AND e.type = 'booking_reminder' AND e.processed_at IS NULL AND b.status = 'confirmed'
       AND ($2 = 0 OR (e.due_at <> b.starts_at - $3::interval AND b.starts_at - $3::interval > $1))`,
    [now, minutes, lead],
  );
  if (!minutes) return;
  const missing = await c.query<{ id: string; due: Date }>(
    `SELECT b.id, b.starts_at - $2::interval AS due FROM bookings b
     WHERE b.status = 'confirmed' AND b.starts_at - $2::interval > $1
       AND NOT EXISTS (
         SELECT 1 FROM alert_events e
         WHERE e.booking_id = b.id AND e.type = 'booking_reminder'
           AND (e.processed_at IS NULL OR (
             e.last_error IS NULL AND (b.rescheduled_at IS NULL OR e.created_at >= b.rescheduled_at)
           ))
       )`,
    [now, lead],
  );
  for (const b of missing.rows) await enqueueBookingAlert(c, merchantId, 'booking_reminder', b.id, now, b.due);
}
