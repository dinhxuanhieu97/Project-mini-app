-- 019: ví Credit (8.1). 1 Credit = 1 đồng. Sổ cái chỉ thêm dòng; số dư trong `wallets` là bản tính sẵn,
-- luôn bằng `balance_after` của dòng sổ cái mới nhất. Mọi thay đổi số dư đi qua các hàm bên dưới.

CREATE TABLE wallets (
  merchant_id  uuid PRIMARY KEY REFERENCES merchants (id) ON DELETE CASCADE,
  -- Nội dung chuyển khoản để nạp: cố định theo shop, không đổi.
  topup_code   text NOT NULL UNIQUE CHECK (topup_code ~ '^NAP[0-9A-F]{10}$'),
  balance      bigint NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE credit_ledger (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id    uuid NOT NULL REFERENCES wallets (merchant_id) ON DELETE CASCADE,
  delta          bigint NOT NULL CHECK (delta <> 0),
  balance_after  bigint NOT NULL CHECK (balance_after >= 0),
  kind           text NOT NULL CHECK (kind IN ('topup', 'addon', 'adjust')),
  -- Mã tham chiếu chống ghi trùng: 'sepay:<mã giao dịch>' khi nạp, mã tiện ích khi mua.
  ref            text NOT NULL CHECK (char_length(ref) BETWEEN 1 AND 120),
  note           text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 200),
  created_at     timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX credit_ledger_topup_once ON credit_ledger (ref) WHERE kind = 'topup';
CREATE INDEX credit_ledger_list_idx ON credit_ledger (merchant_id, created_at DESC);

-- Bất biến kể cả với chủ bảng: không sửa, không xóa từng dòng (xóa shop vẫn xóa theo cascade qua TRUNCATE/ON DELETE).
CREATE FUNCTION credit_ledger_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM wallets WHERE merchant_id = OLD.merchant_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'credit_ledger is append-only' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER credit_ledger_no_update BEFORE UPDATE OR DELETE ON credit_ledger
  FOR EACH ROW EXECUTE FUNCTION credit_ledger_immutable();

-- Giao dịch vào tài khoản ngân hàng của nền tảng (SePay báo). Ghi đúng một lần mỗi mã giao dịch.
CREATE TABLE platform_bank_transactions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_txn_id  text NOT NULL,
  account_number   text NOT NULL,
  amount           bigint NOT NULL CHECK (amount > 0),
  content          text NOT NULL,
  reference_code   text,
  transaction_at   timestamptz NOT NULL,
  received_at      timestamptz NOT NULL DEFAULT now(),
  merchant_id      uuid REFERENCES merchants (id) ON DELETE SET NULL,
  review           text CHECK (review IN ('UNMATCHED', 'AMBIGUOUS', 'OTHER_ACCOUNT')),
  UNIQUE (account_number, provider_txn_id)
);

-- Bí mật của nền tảng, dạng băm. Chỉ quyền quản trị ghi (bước migrate đồng bộ từ biến môi trường);
-- ứng dụng không đọc được. Hàm nạp ví tự kiểm khóa webhook ở đây, nên chèn SQL vào ứng dụng cũng không tự cộng tiền được.
CREATE TABLE platform_secrets (
  name        text PRIMARY KEY,
  value_hash  text NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE platform_secrets ENABLE ROW LEVEL SECURITY;

ALTER TABLE wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_bank_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON wallets USING (merchant_id = current_merchant_id());
CREATE POLICY merchant_isolation ON credit_ledger USING (merchant_id = current_merchant_id());
-- Shop chỉ thấy giao dịch đã khớp với mình; giao dịch chưa khớp chỉ nền tảng xem bằng quyền quản trị.
CREATE POLICY merchant_isolation ON platform_bank_transactions USING (merchant_id = current_merchant_id());

-- Ứng dụng chỉ đọc; ghi qua hàm.
GRANT SELECT ON wallets, credit_ledger, platform_bank_transactions TO saas_app;

-- Mở ví (tạo mã nạp) cho shop của phiên nếu chưa có.
CREATE FUNCTION wallet_open() RETURNS wallets
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE m uuid := current_merchant_id(); w wallets;
BEGIN
  IF m IS NULL THEN RAISE EXCEPTION 'no merchant' USING ERRCODE = '42501'; END IF;
  SELECT * INTO w FROM wallets WHERE merchant_id = m;
  WHILE NOT FOUND LOOP
    BEGIN
      INSERT INTO wallets (merchant_id, topup_code)
        VALUES (m, 'NAP' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)))
        ON CONFLICT (merchant_id) DO NOTHING;
    EXCEPTION WHEN unique_violation THEN NULL; -- trùng mã nạp (rất hiếm): thử mã khác
    END;
    SELECT * INTO w FROM wallets WHERE merchant_id = m;
  END LOOP;
  RETURN w;
END $$;

-- Ghi sổ và đổi số dư trong cùng transaction; khóa ví nên chạy song song không lệch. Dùng nội bộ.
CREATE FUNCTION wallet_post(p_merchant uuid, p_delta bigint, p_kind text, p_ref text, p_note text) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE bal bigint;
BEGIN
  SELECT balance INTO bal FROM wallets WHERE merchant_id = p_merchant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'no wallet' USING ERRCODE = 'P0002'; END IF;
  IF bal + p_delta < 0 THEN
    RAISE EXCEPTION 'insufficient credit' USING ERRCODE = 'CR001', DETAIL = bal::text;
  END IF;
  bal := bal + p_delta;
  INSERT INTO credit_ledger (merchant_id, delta, balance_after, kind, ref, note) VALUES (p_merchant, p_delta, bal, p_kind, p_ref, p_note);
  UPDATE wallets SET balance = bal, updated_at = now() WHERE merchant_id = p_merchant;
  RETURN bal;
END $$;
REVOKE ALL ON FUNCTION wallet_post(uuid, bigint, text, text, text) FROM PUBLIC;

-- Webhook SePay của nền tảng: ghi giao dịch, khớp mã nạp, cộng Credit. Trả 'credited' | 'duplicate' | lý do cần xem lại.
-- Không cần ngữ cảnh shop (khóa webhook đã kiểm ở API); chỉ cộng tiền, không trừ.
CREATE FUNCTION wallet_topup(p_key text, p_txn text, p_account text, p_expected_account text, p_amount bigint, p_content text,
                             p_reference text, p_at timestamptz, p_codes text[]) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE tx uuid; found_ids uuid[];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM platform_secrets WHERE name = 'sepay_platform_webhook'
                 AND value_hash = encode(sha256(convert_to('sepay-webhook:v1:' || coalesce(p_key, ''), 'UTF8')), 'hex')) THEN
    RAISE EXCEPTION 'bad webhook key' USING ERRCODE = '28000';
  END IF;
  IF p_amount <= 0 THEN RETURN 'ignored'; END IF;
  INSERT INTO platform_bank_transactions (provider_txn_id, account_number, amount, content, reference_code, transaction_at)
    VALUES (p_txn, p_account, p_amount, p_content, p_reference, p_at)
    ON CONFLICT (account_number, provider_txn_id) DO NOTHING RETURNING id INTO tx;
  IF tx IS NULL THEN RETURN 'duplicate'; END IF;
  IF p_account <> p_expected_account THEN
    UPDATE platform_bank_transactions SET review = 'OTHER_ACCOUNT' WHERE id = tx; RETURN 'OTHER_ACCOUNT';
  END IF;
  SELECT array_agg(merchant_id ORDER BY merchant_id) INTO found_ids FROM wallets WHERE topup_code = ANY (p_codes);
  IF coalesce(cardinality(found_ids), 0) <> 1 THEN
    UPDATE platform_bank_transactions SET review = CASE WHEN found_ids IS NULL THEN 'UNMATCHED' ELSE 'AMBIGUOUS' END WHERE id = tx;
    RETURN CASE WHEN found_ids IS NULL THEN 'UNMATCHED' ELSE 'AMBIGUOUS' END;
  END IF;
  UPDATE platform_bank_transactions SET merchant_id = found_ids[1] WHERE id = tx;
  PERFORM wallet_post(found_ids[1], p_amount, 'topup', 'sepay:' || p_account || ':' || p_txn, 'Nạp bằng chuyển khoản');
  RETURN 'credited';
END $$;
REVOKE ALL ON FUNCTION wallet_open() FROM PUBLIC;
REVOKE ALL ON FUNCTION wallet_topup(text, text, text, text, bigint, text, text, timestamptz, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wallet_open() TO saas_app;
GRANT EXECUTE ON FUNCTION wallet_topup(text, text, text, text, bigint, text, text, timestamptz, text[]) TO saas_app;

-- Nhận tiện ích nay trừ Credit trong cùng transaction (S81). Không đủ Credit thì không cấp gì.
CREATE OR REPLACE FUNCTION claim_addon(p_key text, p_now timestamptz) RETURNS TABLE (id uuid, expires_at timestamptz)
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
  IF a.price_credit > 0 THEN
    PERFORM wallet_open();
    PERFORM wallet_post(m, -a.price_credit, 'addon', 'addon:' || a.key || ':' || new_id, 'Mua ' || a.name);
  END IF;
  exp := p_now + make_interval(months => a.months);
  INSERT INTO entitlements (id, merchant_id, key, quota, expires_at, source)
    VALUES (new_id, m, a.entitlement_key, a.quota, exp, 'addon:' || a.key);
  RETURN QUERY SELECT new_id, exp;
END $$;
