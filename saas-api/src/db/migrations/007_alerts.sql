-- 007: báo email cho chủ shop. Chép luồng từ PNTicket (026_staff_alerts): ghi sự kiện cùng transaction
-- với nghiệp vụ, tác vụ nền gửi sau, lỗi thì thử lại.

CREATE TABLE alert_settings (
  merchant_id        uuid PRIMARY KEY REFERENCES merchants (id) ON DELETE CASCADE,
  enabled            boolean NOT NULL,
  smtp_host          text NOT NULL,
  smtp_port          integer NOT NULL CHECK (smtp_port IN (465, 587)),
  smtp_user          text NOT NULL,
  smtp_password_enc  text NOT NULL, -- AES-256-GCM, khóa ở biến môi trường của máy chủ
  from_name          text,
  recipients         text[] NOT NULL CHECK (cardinality(recipients) BETWEEN 1 AND 5),
  on_new_order       boolean NOT NULL,
  on_paid            boolean NOT NULL,
  last_sent_at       timestamptz,
  last_error         text,
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE alert_events (
  id               uuid PRIMARY KEY,
  merchant_id      uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  type             text NOT NULL CHECK (type IN ('order_new', 'order_paid')),
  order_id         uuid NOT NULL,
  created_at       timestamptz NOT NULL,
  attempts         integer NOT NULL DEFAULT 0,
  next_attempt_at  timestamptz,
  processed_at     timestamptz,
  last_error       text,
  UNIQUE (merchant_id, order_id, type),
  FOREIGN KEY (order_id, merchant_id) REFERENCES orders (id, merchant_id) ON DELETE CASCADE
);
CREATE INDEX alert_events_pending_idx ON alert_events (created_at) WHERE processed_at IS NULL;

ALTER TABLE alert_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE alert_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON alert_settings
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY merchant_isolation ON alert_events
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());

GRANT SELECT, INSERT, UPDATE ON alert_settings TO saas_app;
GRANT SELECT, INSERT ON alert_events TO saas_app;
GRANT UPDATE (attempts, next_attempt_at, processed_at, last_error) ON alert_events TO saas_app;

-- Tác vụ nền cần biết shop nào có thư chờ gửi. Hàm chạy quyền chủ bảng và chỉ trả mã shop;
-- đọc nội dung sau đó vẫn phải đặt ngữ cảnh shop và chịu RLS.
CREATE FUNCTION pending_alert_merchants(at timestamptz, max_rows integer) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT merchant_id FROM alert_events
        WHERE processed_at IS NULL AND (next_attempt_at IS NULL OR next_attempt_at <= at)
        GROUP BY merchant_id ORDER BY min(created_at) LIMIT max_rows $$;
REVOKE ALL ON FUNCTION pending_alert_merchants(timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pending_alert_merchants(timestamptz, integer) TO saas_app;
