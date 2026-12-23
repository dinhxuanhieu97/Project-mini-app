-- 038: tồn kho (S194).
-- Bảng riêng, không nằm trong content_items.data: lưu form sản phẩm và nhập CSV thay cả data nên sẽ ghi đè số vừa trừ.
-- quantity là số còn bán được (đã trừ các đơn chưa hủy). Không có dòng = không theo dõi, bán không giới hạn như trước.
CREATE TABLE stock_levels (
  id           uuid PRIMARY KEY,
  merchant_id  uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  product_id   uuid NOT NULL,
  -- Mã biến thể trong content_items.data; NULL = sản phẩm không có biến thể.
  variant_id   uuid,
  quantity     integer NOT NULL CHECK (quantity >= 0),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (merchant_id, product_id, variant_id),
  FOREIGN KEY (product_id, merchant_id) REFERENCES content_items (id, merchant_id) ON DELETE CASCADE
);
-- Cho ON DELETE CASCADE khi xóa sản phẩm.
CREATE INDEX stock_levels_product ON stock_levels (product_id, merchant_id);
ALTER TABLE stock_levels ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON stock_levels
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
GRANT SELECT, INSERT, DELETE ON stock_levels TO saas_app;
GRANT UPDATE (quantity, updated_at) ON stock_levels TO saas_app;

-- Dòng tồn mà món này đã trừ lúc đặt; hủy đơn cộng lại đúng dòng đó. NULL = lúc đặt chưa theo dõi, hủy không cộng.
-- Không khóa ngoại (giống product_id): đơn cũ giữ nguyên khi sản phẩm bị xóa hoặc shop tắt theo dõi.
ALTER TABLE order_items ADD COLUMN stock_level_id uuid;

-- Như 037, thêm tồn kho vào quy trình hủy dữ liệu cửa hàng.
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
  DELETE FROM stock_levels WHERE merchant_id = p_merchant;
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
