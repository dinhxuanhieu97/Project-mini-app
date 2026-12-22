-- 037: phí giao hàng và nhận tại cửa hàng (S193).
-- total luôn là số khách phải trả: total = subtotal - discount + shipping_fee.
-- shipping_fee NULL = chưa tính, cửa hàng báo riêng (đơn cũ, cửa hàng chưa cài phí); 0 = miễn phí.
ALTER TABLE orders
  ADD COLUMN subtotal      bigint,
  ADD COLUMN discount      bigint NOT NULL DEFAULT 0,
  ADD COLUMN shipping_fee  bigint CHECK (shipping_fee >= 0),
  ADD COLUMN fulfillment   text NOT NULL DEFAULT 'delivery' CHECK (fulfillment IN ('delivery', 'pickup')),
  -- Chép tên và địa chỉ lúc đặt: { "name", "address" }. NULL khi cửa hàng chưa có chi nhánh nào.
  ADD COLUMN pickup_branch jsonb CHECK (jsonb_typeof(pickup_branch) = 'object' AND pickup_branch ? 'name' AND pickup_branch ? 'address');

UPDATE orders SET subtotal = total;

ALTER TABLE orders
  ALTER COLUMN subtotal SET NOT NULL,
  ALTER COLUMN customer_address DROP NOT NULL,
  ADD CONSTRAINT orders_total_adds_up CHECK (total = subtotal - discount + COALESCE(shipping_fee, 0)),
  ADD CONSTRAINT orders_discount_range CHECK (discount BETWEEN 0 AND subtotal),
  ADD CONSTRAINT orders_fulfillment_fields CHECK (
    CASE fulfillment
      WHEN 'pickup' THEN COALESCE(shipping_fee, 0) = 0
      ELSE customer_address IS NOT NULL AND pickup_branch IS NULL
    END);

-- API bản trước còn chạy trong lúc migration đã xong (và khi phải lùi bản API) không biết cột subtotal.
CREATE FUNCTION orders_fill_subtotal() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.subtotal := NEW.total + NEW.discount - COALESCE(NEW.shipping_fee, 0);
  RETURN NEW;
END $$;
CREATE TRIGGER orders_fill_subtotal BEFORE INSERT ON orders
  FOR EACH ROW WHEN (NEW.subtotal IS NULL) EXECUTE FUNCTION orders_fill_subtotal();

-- Không có dòng = chưa cài: chỉ giao tận nơi, phí báo riêng, như trước khi có tính năng này.
CREATE TABLE shipping_settings (
  merchant_id       uuid PRIMARY KEY REFERENCES merchants (id) ON DELETE CASCADE,
  fee               bigint CHECK (fee BETWEEN 0 AND 10000000),
  free_from         bigint CHECK (free_from BETWEEN 1 AND 1000000000),
  delivery_enabled  boolean NOT NULL DEFAULT true,
  pickup_enabled    boolean NOT NULL DEFAULT false,
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (delivery_enabled OR pickup_enabled),
  CHECK (free_from IS NULL OR COALESCE(fee, 0) > 0)
);
ALTER TABLE shipping_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON shipping_settings
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());

-- Cột tiền và cách nhận trên orders chỉ ghi lúc tạo đơn (đã có quyền INSERT), không cấp UPDATE.
GRANT SELECT, INSERT ON shipping_settings TO saas_app;
GRANT UPDATE (fee, free_from, delivery_enabled, pickup_enabled, updated_at) ON shipping_settings TO saas_app;

-- Như 036, thêm cài đặt giao hàng vào quy trình hủy dữ liệu cửa hàng.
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
  DELETE FROM shipping_settings WHERE merchant_id = p_merchant;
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
