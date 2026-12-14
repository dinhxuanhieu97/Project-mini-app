-- 029: số tài khoản shop từng nhận tiền và lúc thôi dùng (S215).
-- Khách đã mở QR trước lúc shop đổi tài khoản vẫn chuyển vào số cũ; đơn đặt trước `replaced_at` vẫn được ghi nhận.
-- Tài khoản đã đổi trước migration này không có lịch sử.

CREATE TABLE payment_account_history (
  merchant_id     uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  account_number  text NOT NULL CHECK (account_number ~ '^[0-9A-Za-z]{4,30}$'),
  -- Lần thôi dùng gần nhất. Chỉ cần mốc này: đơn đặt trước nó đã từng hiện QR của số này,
  -- lúc đặt hoặc khi mở lại trong lần dùng cuối.
  replaced_at     timestamptz NOT NULL,
  PRIMARY KEY (merchant_id, account_number)
);

ALTER TABLE payment_account_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON payment_account_history
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());

GRANT SELECT, INSERT ON payment_account_history TO saas_app;
GRANT UPDATE (replaced_at) ON payment_account_history TO saas_app;

-- Như 026, thêm payment_account_history. CREATE OR REPLACE giữ nguyên quyền đã thu hồi ở 026.
CREATE OR REPLACE FUNCTION purge_shop_data(p_merchant uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM merchants WHERE id = p_merchant AND status = 'deleted' AND purged_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'shop is not waiting to be purged' USING ERRCODE = 'P0002'; END IF;

  DELETE FROM alert_events WHERE merchant_id = p_merchant;
  DELETE FROM alert_settings WHERE merchant_id = p_merchant;
  DELETE FROM bank_transactions WHERE merchant_id = p_merchant;
  DELETE FROM order_items WHERE merchant_id = p_merchant;
  DELETE FROM orders WHERE merchant_id = p_merchant;
  DELETE FROM bookings WHERE merchant_id = p_merchant;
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
