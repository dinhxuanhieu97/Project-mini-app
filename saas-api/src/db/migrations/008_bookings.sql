-- 008: đặt lịch dịch vụ. Lịch hẹn chép lại tên dịch vụ, giá, thời lượng lúc đặt
-- (service_id cố ý không có FK). Giờ lưu timestamptz, giờ mở cửa tính theo phút trong ngày ở Việt Nam.

CREATE TABLE booking_settings (
  merchant_id       uuid PRIMARY KEY REFERENCES merchants (id) ON DELETE CASCADE,
  enabled           boolean NOT NULL,
  open_days         smallint[] NOT NULL CHECK (cardinality(open_days) BETWEEN 1 AND 7),
  open_minute       smallint NOT NULL CHECK (open_minute BETWEEN 0 AND 1439),
  close_minute      smallint NOT NULL CHECK (close_minute BETWEEN 1 AND 1439),
  step_minutes      smallint NOT NULL CHECK (step_minutes IN (15, 30, 60)),
  lead_minutes      integer NOT NULL CHECK (lead_minutes BETWEEN 0 AND 10080),
  max_days_ahead    smallint NOT NULL CHECK (max_days_ahead BETWEEN 1 AND 60),
  capacity          smallint NOT NULL CHECK (capacity BETWEEN 1 AND 50),
  reminder_minutes  integer NOT NULL CHECK (reminder_minutes BETWEEN 0 AND 2880),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (close_minute > open_minute)
);

CREATE TABLE booking_staff (
  id           uuid PRIMARY KEY,
  merchant_id  uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  active       boolean NOT NULL,
  position     smallint NOT NULL,
  UNIQUE (id, merchant_id)
);

CREATE TABLE bookings (
  id              uuid PRIMARY KEY,
  merchant_id     uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  code            text NOT NULL,
  client_ref      uuid NOT NULL,
  status          text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'done', 'no_show', 'cancelled')),
  service_id      uuid NOT NULL,
  service_name    text NOT NULL,
  price           bigint NOT NULL CHECK (price >= 0),
  duration_min    smallint NOT NULL CHECK (duration_min BETWEEN 5 AND 1440),
  staff_id        uuid,
  staff_name      text,
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL,
  customer_name   text NOT NULL CHECK (char_length(customer_name) BETWEEN 1 AND 80),
  customer_phone  text NOT NULL CHECK (customer_phone ~ '^0[0-9]{9}$'),
  note            text CHECK (char_length(note) <= 500),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, client_ref),
  UNIQUE (merchant_id, code),
  UNIQUE (id, merchant_id),
  FOREIGN KEY (staff_id, merchant_id) REFERENCES booking_staff (id, merchant_id),
  CHECK (ends_at > starts_at)
);
CREATE INDEX bookings_time_idx ON bookings (merchant_id, starts_at);
CREATE INDEX bookings_phone_idx ON bookings (merchant_id, customer_phone, starts_at);

ALTER TABLE booking_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON booking_settings
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY merchant_isolation ON booking_staff
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY merchant_isolation ON bookings
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());

-- Nhân viên chỉ được tắt, không xóa; lịch hẹn sau khi tạo chỉ đổi được trạng thái.
GRANT SELECT, INSERT, UPDATE ON booking_settings, booking_staff TO saas_app;
GRANT SELECT, INSERT ON bookings TO saas_app;
GRANT UPDATE (status, updated_at) ON bookings TO saas_app;

-- Hàng đợi thư (007) nhận thêm sự kiện của lịch hẹn. due_at: lúc cần gửi (thư nhắc nằm ở tương lai).
ALTER TABLE alert_settings ADD COLUMN on_booking boolean NOT NULL DEFAULT true;
ALTER TABLE alert_events ALTER COLUMN order_id DROP NOT NULL;
ALTER TABLE alert_events ADD COLUMN booking_id uuid;
ALTER TABLE alert_events ADD COLUMN due_at timestamptz;
UPDATE alert_events SET due_at = created_at;
ALTER TABLE alert_events ALTER COLUMN due_at SET NOT NULL;
ALTER TABLE alert_events DROP CONSTRAINT alert_events_type_check;
ALTER TABLE alert_events ADD CONSTRAINT alert_events_type_check CHECK (type IN ('order_new', 'order_paid', 'booking_new', 'booking_reminder'));
ALTER TABLE alert_events ADD CONSTRAINT alert_events_target_check CHECK (num_nonnulls(order_id, booking_id) = 1);
ALTER TABLE alert_events ADD FOREIGN KEY (booking_id, merchant_id) REFERENCES bookings (id, merchant_id) ON DELETE CASCADE;
CREATE UNIQUE INDEX alert_events_booking_once ON alert_events (merchant_id, booking_id, type);
