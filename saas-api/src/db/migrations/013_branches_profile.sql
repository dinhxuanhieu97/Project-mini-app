-- 013: chi nhánh (một loại nội dung) và thông tin giới thiệu của cửa hàng.
ALTER TABLE content_items DROP CONSTRAINT content_items_kind_check;
ALTER TABLE content_items ADD CONSTRAINT content_items_kind_check
  CHECK (kind IN ('banner', 'service', 'promotion', 'post', 'category', 'product', 'branch'));

CREATE TABLE shop_profiles (
  merchant_id uuid PRIMARY KEY REFERENCES merchants (id) ON DELETE CASCADE,
  data jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE shop_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON shop_profiles
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
GRANT SELECT, INSERT, UPDATE ON shop_profiles TO saas_app;
