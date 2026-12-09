-- 016: kho tiện ích. Danh mục tiện ích do nền tảng định giá; nhận tiện ích = cấp một dòng entitlements có hạn.
-- Giá (Credit) đã lưu nhưng chưa trừ tiền: ví Credit (8.1) làm sau.

CREATE TABLE addons (
  key             text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_-]{1,40}$'),
  name            text NOT NULL,
  entitlement_key text NOT NULL,
  quota           bigint NOT NULL CHECK (quota > 0),
  months          int NOT NULL DEFAULT 12 CHECK (months BETWEEN 1 AND 60),
  price_credit    bigint NOT NULL CHECK (price_credit >= 0),
  sort_order      int NOT NULL DEFAULT 0,
  active          boolean NOT NULL DEFAULT true
);

INSERT INTO addons (key, name, entitlement_key, quota, price_credit, sort_order) VALUES
  ('storage-5gb',   '+5 GB dung lượng',   'storage_bytes', 5368709120,    149000, 10),
  ('storage-30gb',  '+30 GB dung lượng',  'storage_bytes', 32212254720,   449000, 20),
  ('storage-100gb', '+100 GB dung lượng', 'storage_bytes', 107374182400,  899000, 30),
  ('branch-1',      '+1 chi nhánh',       'items.branch',  1,             499000, 40),
  ('branch-5',      '+5 chi nhánh',       'items.branch',  5,            1499000, 50),
  ('branch-20',     '+20 chi nhánh',      'items.branch',  20,           4999000, 60);

GRANT SELECT ON addons TO saas_app;

-- Ứng dụng không tự INSERT vào entitlements được (tránh tự cấp quyền khi bị chèn SQL): chỉ qua hàm này,
-- luôn cấp cho shop đang đặt trong phiên (RLS) và chỉ các tiện ích đang bán.
CREATE FUNCTION claim_addon(p_key text, p_now timestamptz) RETURNS TABLE (id uuid, expires_at timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  a addons%ROWTYPE;
  m uuid := current_merchant_id();
  new_id uuid := gen_random_uuid();
  exp timestamptz;
BEGIN
  IF m IS NULL THEN RAISE EXCEPTION 'no merchant' USING ERRCODE = '42501'; END IF;
  SELECT * INTO a FROM addons WHERE key = p_key AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'addon not found' USING ERRCODE = 'P0002'; END IF;
  exp := p_now + make_interval(months => a.months);
  INSERT INTO entitlements (id, merchant_id, key, quota, expires_at, source)
    VALUES (new_id, m, a.entitlement_key, a.quota, exp, 'addon:' || a.key);
  RETURN QUERY SELECT new_id, exp;
END $$;
REVOKE ALL ON FUNCTION claim_addon(text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_addon(text, timestamptz) TO saas_app;
