-- 026: xóa hẳn dữ liệu cửa hàng đã xóa (S176). KHÔNG HOÀN TÁC ĐƯỢC.
-- Giữ lại: dòng merchants (đánh dấu purged_at), ví, sổ Credit, giao dịch nạp, thông tin xuất hóa đơn,
-- hóa đơn (chứng từ kế toán) và nhật ký bảo mật. Mọi dữ liệu khác của cửa hàng bị xóa.
-- Thêm bảng mới có merchant_id thì phải thêm vào purge_shop_data (test shop-removal soi theo cột merchant_id).

ALTER TABLE merchants ADD COLUMN purged_at timestamptz;
ALTER TABLE merchants ADD CONSTRAINT merchants_purged_at_check CHECK (purged_at IS NULL OR status = 'deleted');

ALTER TABLE security_events DROP CONSTRAINT security_events_action_check;
ALTER TABLE security_events ADD CONSTRAINT security_events_action_check CHECK (action IN (
  'totp_enabled', 'totp_disabled', 'recovery_codes_regenerated', 'recovery_code_used',
  'member_invited', 'invite_revoked', 'invite_accepted', 'member_role_changed', 'member_removed',
  'shop_deleted', 'shop_restored', 'shop_purged'));

-- Nội bộ: không cấp cho saas_app. Chỉ hai hàm bên dưới gọi.
CREATE FUNCTION purge_shop_data(p_merchant uuid) RETURNS void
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
  DELETE FROM payment_accounts WHERE merchant_id = p_merchant;
  DELETE FROM apps WHERE merchant_id = p_merchant; -- kéo theo bản nháp và bản phát hành
  DELETE FROM entitlements WHERE merchant_id = p_merchant;
  DELETE FROM plan_reminders WHERE merchant_id = p_merchant;
  DELETE FROM merchant_invites WHERE merchant_id = p_merchant;
  DELETE FROM merchant_members WHERE merchant_id = p_merchant;

  UPDATE merchants SET purged_at = now() WHERE id = p_merchant;
END $$;

-- Chủ cửa hàng tự xóa hẳn cửa hàng đã xóa đang đặt trong ngữ cảnh.
CREATE FUNCTION purge_shop() RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM merchants m JOIN merchant_members mm ON mm.merchant_id = m.id
    WHERE m.id = current_merchant_id() AND m.status = 'deleted' AND m.purged_at IS NULL
      AND mm.user_id = current_user_id() AND mm.role = 'OWNER') THEN
    RETURN false;
  END IF;
  PERFORM purge_shop_data(current_merchant_id());
  RETURN true;
END $$;

-- Tác vụ nền: cửa hàng đã xóa quá 30 ngày. Hạn tính bằng giờ của DB, ứng dụng không truyền vào được.
CREATE FUNCTION purge_expired_shops(p_max integer) RETURNS SETOF uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE shop uuid;
BEGIN
  FOR shop IN
    SELECT id FROM merchants
    WHERE status = 'deleted' AND purged_at IS NULL AND deleted_at <= now() - interval '30 days'
    ORDER BY deleted_at LIMIT p_max FOR UPDATE SKIP LOCKED
  LOOP
    PERFORM purge_shop_data(shop);
    INSERT INTO security_events (merchant_id, action) VALUES (shop, 'shop_purged');
    RETURN NEXT shop;
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION purge_shop_data(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION purge_shop() FROM PUBLIC;
REVOKE ALL ON FUNCTION purge_expired_shops(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION purge_shop(), purge_expired_shops(integer) TO saas_app;
