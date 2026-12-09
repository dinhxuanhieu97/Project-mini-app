-- 020: quản trị viên nền tảng và xử lý tiền nạp không khớp (S83).
-- Quyền quản trị chỉ cấp bằng quyền quản trị DB (lệnh `pnpm platform-admin`); ứng dụng chỉ đọc.

CREATE TABLE platform_admins (
  user_id     uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON platform_admins TO saas_app;

CREATE FUNCTION is_platform_admin() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT current_user_id() IS NOT NULL AND EXISTS (SELECT 1 FROM platform_admins WHERE user_id = current_user_id()) $$;
REVOKE ALL ON FUNCTION is_platform_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION is_platform_admin() TO saas_app;

-- Kết quả xử lý tay và nhật ký người duyệt. Chỉ ghi qua hàm bên dưới.
ALTER TABLE platform_bank_transactions
  ADD COLUMN resolution       text CHECK (resolution IN ('ASSIGNED', 'REFUNDED', 'IGNORED')),
  ADD COLUMN resolved_by      uuid REFERENCES users (id),
  ADD COLUMN resolved_at      timestamptz,
  ADD COLUMN resolution_note  text CHECK (char_length(resolution_note) BETWEEN 1 AND 300),
  ADD CONSTRAINT platform_tx_resolution_complete CHECK ((resolution IS NULL) = (resolved_by IS NULL) AND (resolution IS NULL) = (resolved_at IS NULL));

-- Quản trị viên nền tảng xem mọi giao dịch vào tài khoản nền tảng và tra được ví theo mã nạp.
CREATE POLICY platform_admin_read ON platform_bank_transactions FOR SELECT USING (is_platform_admin());
CREATE POLICY platform_admin_read ON wallets FOR SELECT USING (is_platform_admin());
CREATE POLICY platform_admin_read ON merchants FOR SELECT USING (is_platform_admin());

-- Gán một giao dịch chưa khớp cho shop có mã nạp `p_code`: cộng đủ số tiền, ghi sổ đúng một lần.
CREATE FUNCTION platform_assign_topup(p_tx uuid, p_code text, p_note text) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE t platform_bank_transactions; w uuid; bal bigint;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'not platform admin' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM platform_bank_transactions WHERE id = p_tx FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'transaction not found' USING ERRCODE = 'P0002'; END IF;
  IF t.merchant_id IS NOT NULL OR t.resolution IS NOT NULL OR t.review IS NULL THEN
    RAISE EXCEPTION 'transaction already handled' USING ERRCODE = 'CR002';
  END IF;
  SELECT merchant_id INTO w FROM wallets WHERE topup_code = upper(btrim(p_code));
  IF NOT FOUND THEN RAISE EXCEPTION 'wallet not found' USING ERRCODE = 'CR003'; END IF;
  bal := wallet_post(w, t.amount, 'topup', 'manual:' || t.id, 'Nạp bằng chuyển khoản (đối soát tay)');
  UPDATE platform_bank_transactions
    SET merchant_id = w, resolution = 'ASSIGNED', resolved_by = current_user_id(), resolved_at = now(), resolution_note = p_note
    WHERE id = p_tx;
  RETURN bal;
END $$;

-- Đóng giao dịch không cộng cho ai: đã hoàn tiền cho người chuyển, hoặc bỏ qua (ví dụ tiền không phải nạp ví).
CREATE FUNCTION platform_close_topup(p_tx uuid, p_resolution text, p_note text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE t platform_bank_transactions;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'not platform admin' USING ERRCODE = '42501'; END IF;
  IF p_resolution NOT IN ('REFUNDED', 'IGNORED') THEN RAISE EXCEPTION 'bad resolution' USING ERRCODE = '22023'; END IF;
  SELECT * INTO t FROM platform_bank_transactions WHERE id = p_tx FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'transaction not found' USING ERRCODE = 'P0002'; END IF;
  IF t.merchant_id IS NOT NULL OR t.resolution IS NOT NULL OR t.review IS NULL THEN
    RAISE EXCEPTION 'transaction already handled' USING ERRCODE = 'CR002';
  END IF;
  UPDATE platform_bank_transactions
    SET resolution = p_resolution, resolved_by = current_user_id(), resolved_at = now(), resolution_note = p_note
    WHERE id = p_tx;
END $$;

REVOKE ALL ON FUNCTION platform_assign_topup(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform_close_topup(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_assign_topup(uuid, text, text) TO saas_app;
GRANT EXECUTE ON FUNCTION platform_close_topup(uuid, text, text) TO saas_app;
