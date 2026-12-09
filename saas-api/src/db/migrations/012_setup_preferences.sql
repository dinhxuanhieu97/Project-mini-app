-- 012: lưu trạng thái ẩn checklist theo cửa hàng, dùng được trên nhiều thiết bị.
CREATE TABLE setup_preferences (
  merchant_id uuid PRIMARY KEY REFERENCES merchants (id) ON DELETE CASCADE,
  hidden boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE setup_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON setup_preferences
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
GRANT SELECT, INSERT, UPDATE ON setup_preferences TO saas_app;
