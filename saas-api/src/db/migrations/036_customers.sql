-- 036: khách hàng của cửa hàng (S192). Tự có khi đặt đơn hoặc đặt lịch, nhận ra theo số điện thoại trong từng cửa hàng.
-- Số đơn, tổng đã mua, lần gần nhất tính thẳng từ đơn và lịch, không lưu bộ đếm.
CREATE FUNCTION customer_tags_valid(tags text[]) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
  SELECT cardinality(tags) <= 10
    AND NOT EXISTS (SELECT 1 FROM unnest(tags) AS t(tag) WHERE tag IS NULL OR char_length(btrim(tag)) NOT BETWEEN 1 AND 30)
$$;

CREATE TABLE customers (
  id            uuid PRIMARY KEY,
  merchant_id   uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  phone         text CHECK (phone ~ '^0[0-9]{9}$'),
  -- Dành cho đăng nhập Zalo (S198); chưa có mã nào ghi cột này.
  zalo_user_id  text CHECK (char_length(zalo_user_id) BETWEEN 1 AND 100),
  name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  note          text CHECK (char_length(note) BETWEEN 1 AND 1000),
  tags          text[] NOT NULL DEFAULT '{}' CHECK (customer_tags_valid(tags)),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, merchant_id),
  UNIQUE (merchant_id, phone),
  UNIQUE (merchant_id, zalo_user_id),
  CHECK (phone IS NOT NULL OR zalo_user_id IS NOT NULL)
);

-- Lịch cửa hàng tự thêm có thể không có số điện thoại: customer_id để trống.
-- ON DELETE để mặc định (NO ACTION): ứng dụng không xóa được khách, xóa hẳn cửa hàng thì xóa đơn và lịch trước.
ALTER TABLE orders ADD COLUMN customer_id uuid;
ALTER TABLE bookings ADD COLUMN customer_id uuid;
ALTER TABLE orders ADD FOREIGN KEY (customer_id, merchant_id) REFERENCES customers (id, merchant_id);
ALTER TABLE bookings ADD FOREIGN KEY (customer_id, merchant_id) REFERENCES customers (id, merchant_id);

-- Khách từ đơn và lịch đã có: tên theo lần mới nhất, ngày bắt đầu theo lần đầu tiên.
INSERT INTO customers (id, merchant_id, phone, name, created_at)
SELECT gen_random_uuid(), merchant_id, phone, (array_agg(name ORDER BY at DESC))[1], min(at)
FROM (
  SELECT merchant_id, customer_phone AS phone, customer_name AS name, created_at AS at FROM orders
  UNION ALL
  SELECT merchant_id, customer_phone, customer_name, created_at FROM bookings WHERE customer_phone IS NOT NULL
) seen
GROUP BY merchant_id, phone;
UPDATE orders o SET customer_id = c.id FROM customers c WHERE c.merchant_id = o.merchant_id AND c.phone = o.customer_phone;
UPDATE bookings b SET customer_id = c.id FROM customers c WHERE c.merchant_id = b.merchant_id AND c.phone = b.customer_phone;

CREATE INDEX orders_customer_idx ON orders (merchant_id, customer_id, id DESC);
CREATE INDEX bookings_customer_idx ON bookings (merchant_id, customer_id, starts_at DESC);

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON customers
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());

-- customer_id chỉ ghi lúc tạo đơn, lịch (đã có quyền INSERT), không cấp UPDATE.
GRANT SELECT, INSERT ON customers TO saas_app;
GRANT UPDATE (name, note, tags) ON customers TO saas_app;

-- Như 035, thêm khách hàng vào quy trình hủy dữ liệu cửa hàng.
CREATE OR REPLACE FUNCTION purge_shop_data(p_merchant uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM merchants WHERE id = p_merchant AND status = 'deleted' AND purged_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'shop is not waiting to be purged' USING ERRCODE = 'P0002'; END IF;

  DELETE FROM alert_events WHERE merchant_id = p_merchant;
  DELETE FROM alert_settings WHERE merchant_id = p_merchant;
  DELETE FROM dossiers WHERE merchant_id = p_merchant;
  DELETE FROM feedback_tickets WHERE merchant_id = p_merchant;
  DELETE FROM feedback_settings WHERE merchant_id = p_merchant;
  DELETE FROM bank_transactions WHERE merchant_id = p_merchant;
  DELETE FROM order_items WHERE merchant_id = p_merchant;
  DELETE FROM orders WHERE merchant_id = p_merchant;
  DELETE FROM bookings WHERE merchant_id = p_merchant;
  DELETE FROM customers WHERE merchant_id = p_merchant; -- sau đơn và lịch vì hai bảng đó trỏ tới
  DELETE FROM booking_staff WHERE merchant_id = p_merchant;
  DELETE FROM booking_settings WHERE merchant_id = p_merchant;
  DELETE FROM content_items WHERE merchant_id = p_merchant;
  DELETE FROM shop_profiles WHERE merchant_id = p_merchant;
  DELETE FROM setup_preferences WHERE merchant_id = p_merchant;
  DELETE FROM media WHERE merchant_id = p_merchant;
  DELETE FROM payment_account_history WHERE merchant_id = p_merchant;
  DELETE FROM payment_accounts WHERE merchant_id = p_merchant;
  DELETE FROM apps WHERE merchant_id = p_merchant; -- kéo theo bản nháp và bản phát hành
  DELETE FROM entitlements WHERE merchant_id = p_merchant;
  DELETE FROM plan_reminders WHERE merchant_id = p_merchant;
  DELETE FROM merchant_invites WHERE merchant_id = p_merchant;
  DELETE FROM merchant_members WHERE merchant_id = p_merchant;

  UPDATE merchants SET purged_at = now() WHERE id = p_merchant;
END $$;
