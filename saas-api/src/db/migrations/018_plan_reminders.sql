-- 018: thư nhắc gia hạn gói (S82). Nền tảng gửi tới email các OWNER, không qua SMTP riêng của shop.
-- Khóa chống trùng gồm cả `expires_at`: gia hạn sang ngày mới thì có vòng nhắc mới.

CREATE TABLE plan_reminders (
  merchant_id      uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  expires_at       timestamptz NOT NULL,
  kind             text NOT NULL CHECK (kind IN ('7d', '1d', 'expired')),
  created_at       timestamptz NOT NULL,
  attempts         integer NOT NULL DEFAULT 0,
  next_attempt_at  timestamptz,
  processed_at     timestamptz,
  last_error       text,
  PRIMARY KEY (merchant_id, expires_at, kind)
);
CREATE INDEX plan_reminders_pending_idx ON plan_reminders (created_at) WHERE processed_at IS NULL;

ALTER TABLE plan_reminders ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON plan_reminders
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
GRANT SELECT ON plan_reminders TO saas_app;
GRANT UPDATE (attempts, next_attempt_at, processed_at, last_error) ON plan_reminders TO saas_app;

-- Xếp thư nhắc cho mọi shop đến hạn. Chạy quyền chủ bảng vì phải quét mọi shop; chỉ ghi hàng đợi, trả số dòng mới.
-- Mỗi mốc gửi một lần: còn ≤ 7 ngày (nhưng > 1 ngày), còn ≤ 1 ngày, và vừa hết hạn (trong 3 ngày đầu).
CREATE FUNCTION enqueue_plan_reminders(at timestamptz) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n integer;
BEGIN
  INSERT INTO plan_reminders (merchant_id, expires_at, kind, created_at)
  SELECT m.id, m.plan_expires_at,
         CASE WHEN m.plan_expires_at <= at THEN 'expired'
              WHEN m.plan_expires_at <= at + interval '1 day' THEN '1d'
              ELSE '7d' END,
         at
  FROM merchants m
  WHERE m.status = 'active' AND m.plan_expires_at IS NOT NULL
    AND m.plan_expires_at <= at + interval '7 days'
    AND m.plan_expires_at > at - interval '3 days'
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION enqueue_plan_reminders(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION enqueue_plan_reminders(timestamptz) TO saas_app;

-- Chỉ trả mã shop có thư nhắc chờ gửi; đọc nội dung vẫn phải đặt ngữ cảnh shop và chịu RLS.
CREATE FUNCTION pending_plan_reminder_merchants(at timestamptz, max_rows integer) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT merchant_id FROM plan_reminders
        WHERE processed_at IS NULL AND (next_attempt_at IS NULL OR next_attempt_at <= at)
        GROUP BY merchant_id ORDER BY min(created_at) LIMIT max_rows $$;
REVOKE ALL ON FUNCTION pending_plan_reminder_merchants(timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pending_plan_reminder_merchants(timestamptz, integer) TO saas_app;
