-- 035: hồ sơ hành chính để người dân tra cứu (S345).
-- Chỉ lưu 4 số cuối điện thoại: đủ để tra, không giữ số đầy đủ.
CREATE TABLE dossiers (
  id uuid PRIMARY KEY,
  merchant_id uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  receipt_code text NOT NULL CHECK (receipt_code ~ '^[A-Z0-9][A-Z0-9./_-]{2,39}$'),
  procedure_name text NOT NULL CHECK (char_length(procedure_name) BETWEEN 1 AND 200),
  received_on date NOT NULL,
  due_on date CHECK (due_on >= received_on),
  status text NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'processing', 'supplement', 'ready', 'returned', 'rejected')),
  note text CHECK (char_length(note) BETWEEN 1 AND 500),
  applicant_name text CHECK (char_length(applicant_name) BETWEEN 1 AND 80),
  phone_last4 text NOT NULL CHECK (phone_last4 ~ '^[0-9]{4}$'),
  -- Chống dò 4 số cuối: số lần sai liên tiếp và lúc bắt đầu đếm.
  lookup_failures integer NOT NULL DEFAULT 0 CHECK (lookup_failures >= 0),
  lookup_failed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users (id) ON DELETE SET NULL,
  UNIQUE (merchant_id, receipt_code),
  CHECK (status NOT IN ('supplement', 'rejected') OR note IS NOT NULL)
);
CREATE INDEX dossiers_list_idx ON dossiers (merchant_id, id DESC);
CREATE INDEX dossiers_status_idx ON dossiers (merchant_id, status, id DESC);

-- Bỏ dấu tiếng Việt và viết thường để tìm "binh" ra "Bình" (DB không có unaccent). Phía API gấp chữ tìm bằng fold() cùng cách.
CREATE FUNCTION fold_vi(t text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog AS $$
  SELECT lower(translate(t, 'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ', 'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyydaaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd'))
$$;

ALTER TABLE dossiers ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON dossiers
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());

GRANT SELECT, INSERT, DELETE ON dossiers TO saas_app;
GRANT UPDATE (receipt_code, procedure_name, received_on, due_on, status, note, applicant_name, phone_last4,
  lookup_failures, lookup_failed_at, updated_at, updated_by) ON dossiers TO saas_app;

-- Như 034, thêm hồ sơ vào quy trình hủy dữ liệu cửa hàng.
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
