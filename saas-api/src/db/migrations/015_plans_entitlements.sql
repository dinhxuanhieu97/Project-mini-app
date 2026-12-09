-- 015: gói dịch vụ và quyền lợi (hạn mức). Hạn mức hiệu lực = giới hạn của gói + các quyền lợi còn hạn cộng thêm.
-- Mức đã dùng không lưu bộ đếm: tính trực tiếp từ bảng dữ liệu nên không lệch.

CREATE TABLE plans (
  key        text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_-]{1,30}$'),
  name       text NOT NULL,
  limits     jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Giữ đúng các giới hạn đang chạy trong mã trước đây.
INSERT INTO plans (key, name, limits) VALUES (
  'free', 'Miễn phí',
  '{"storage_bytes": 209715200,
    "items.banner": 200, "items.service": 200, "items.promotion": 200, "items.post": 200,
    "items.category": 200, "items.product": 500, "items.branch": 50}'
);

ALTER TABLE merchants ADD COLUMN plan_key text NOT NULL DEFAULT 'free' REFERENCES plans (key);

-- Quyền lợi cấp thêm (mua tiện ích, khuyến mãi): `quota` cộng vào giới hạn của gói đến khi hết hạn.
CREATE TABLE entitlements (
  id          uuid PRIMARY KEY,
  merchant_id uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  key         text NOT NULL CHECK (char_length(key) BETWEEN 1 AND 60),
  quota       bigint NOT NULL CHECK (quota > 0),
  expires_at  timestamptz,
  source      text NOT NULL DEFAULT 'manual' CHECK (char_length(source) BETWEEN 1 AND 60),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX entitlements_merchant_idx ON entitlements (merchant_id, key);

ALTER TABLE entitlements ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON entitlements
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());

-- Ứng dụng chỉ đọc: quyền lợi do nền tảng cấp (kho tiện ích 8.2), chủ shop không tự thêm được.
GRANT SELECT ON plans TO saas_app;
GRANT SELECT ON entitlements TO saas_app;

-- Ứng dụng không được tự đổi gói hay trạng thái của shop (kể cả khi bị chèn SQL): chỉ ghi các cột dưới đây.
REVOKE INSERT, UPDATE ON merchants FROM saas_app;
GRANT INSERT (id, name) ON merchants TO saas_app;
GRANT UPDATE (name) ON merchants TO saas_app;
