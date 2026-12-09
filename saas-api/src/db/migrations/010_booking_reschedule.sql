-- 010: shop đổi giờ lịch hẹn. Mã lịch và client_ref giữ nguyên nên khách vẫn xem được trên Mini App.
ALTER TABLE bookings ADD COLUMN rescheduled_at timestamptz;
GRANT UPDATE (starts_at, ends_at, staff_id, staff_name, rescheduled_at) ON bookings TO saas_app;

-- Đổi giờ thì khép thư nhắc cũ và xếp thư mới, nên "mỗi lịch mỗi loại một lần" chỉ tính trên thư còn chờ.
-- Không cấp quyền xóa hàng đợi cho role ứng dụng.
DROP INDEX alert_events_booking_once;
CREATE UNIQUE INDEX alert_events_booking_pending ON alert_events (merchant_id, booking_id, type) WHERE processed_at IS NULL;
