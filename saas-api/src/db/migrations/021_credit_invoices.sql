-- 021: chốt quy đổi Credit và hóa đơn tiền nạp (S84).
-- 1 Credit = 1.000đ. Giá đã gồm VAT. Credit không hoàn lại thành tiền.
-- Hóa đơn lập theo từng lần nhận tiền nạp (thu tiền trước khi cung cấp dịch vụ); nền tảng xuất tay trên phần mềm
-- hóa đơn điện tử rồi ghi số hóa đơn vào đây.

CREATE FUNCTION credit_vnd() RETURNS bigint LANGUAGE sql IMMUTABLE AS $$ SELECT 1000::bigint $$;

-- Đổi dữ liệu đang có từ đơn vị đồng sang Credit (chỉ có dữ liệu thử, chưa có production).
-- Tiền nạp làm tròn xuống; tiền mua tiện ích chia hết. Dòng về 0 thì bỏ. Số dư tính lại từ sổ cái.
UPDATE addons SET price_credit = price_credit / 1000;
ALTER TABLE credit_ledger DISABLE TRIGGER credit_ledger_no_update;
DELETE FROM credit_ledger WHERE abs(delta) < 1000;
UPDATE credit_ledger SET delta = CASE WHEN delta > 0 THEN delta / 1000 ELSE -((-delta + 999) / 1000) END;
UPDATE credit_ledger l SET balance_after = s.running
  FROM (SELECT id, sum(delta) OVER (PARTITION BY merchant_id ORDER BY created_at, id) AS running FROM credit_ledger) s
  WHERE s.id = l.id;
ALTER TABLE credit_ledger ENABLE TRIGGER credit_ledger_no_update;
UPDATE wallets w SET balance = coalesce((SELECT l.balance_after FROM credit_ledger l WHERE l.merchant_id = w.merchant_id
                                         ORDER BY l.created_at DESC, l.id DESC LIMIT 1), 0);

-- Tiền dưới 1.000đ không đổi được Credit nào: để quản trị viên xử lý tay (hoàn hoặc bỏ qua).
ALTER TABLE platform_bank_transactions DROP CONSTRAINT platform_bank_transactions_review_check;
ALTER TABLE platform_bank_transactions ADD CONSTRAINT platform_bank_transactions_review_check
  CHECK (review IN ('UNMATCHED', 'AMBIGUOUS', 'OTHER_ACCOUNT', 'TOO_SMALL'));

-- Thông tin xuất hóa đơn của shop. OWNER/ADMIN sửa qua API.
CREATE TABLE billing_profiles (
  merchant_id  uuid PRIMARY KEY REFERENCES merchants (id) ON DELETE CASCADE,
  buyer_type   text NOT NULL CHECK (buyer_type IN ('company', 'personal')),
  tax_code     text CHECK (tax_code ~ '^([0-9]{10}(-[0-9]{3})?|[0-9]{12})$'),
  legal_name   text NOT NULL CHECK (char_length(legal_name) BETWEEN 1 AND 200),
  address      text NOT NULL CHECK (char_length(address) BETWEEN 1 AND 300),
  email        text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (buyer_type = 'personal' OR tax_code IS NOT NULL)
);
ALTER TABLE billing_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON billing_profiles USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY platform_admin_read ON billing_profiles FOR SELECT USING (is_platform_admin());
GRANT SELECT, INSERT, UPDATE ON billing_profiles TO saas_app;

-- Một hóa đơn cho mỗi lần tiền nạp được cộng vào ví. Ứng dụng chỉ đọc; ghi qua hàm.
CREATE TABLE invoices (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id     uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  bank_tx_id      uuid NOT NULL UNIQUE REFERENCES platform_bank_transactions (id),
  credits         bigint NOT NULL CHECK (credits > 0),
  -- Tiền đã nhận (gồm thuế). vat_rate NULL = không chịu thuế. Thuế suất chốt lúc nhận tiền.
  total_vnd       bigint NOT NULL CHECK (total_vnd > 0),
  vat_rate        numeric(4, 2) CHECK (vat_rate >= 0 AND vat_rate < 100),
  pretax_vnd      bigint NOT NULL,
  vat_vnd         bigint NOT NULL,
  paid_at         timestamptz NOT NULL,
  status          text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ISSUED')),
  -- Người mua chụp lại lúc xuất; NULL khi shop chưa khai thông tin (hóa đơn không ghi tên người mua).
  buyer           jsonb,
  invoice_series  text CHECK (char_length(invoice_series) BETWEEN 1 AND 20),
  invoice_no      text CHECK (invoice_no ~ '^[0-9]{1,8}$'),
  issued_on       date,
  issued_by       uuid REFERENCES users (id),
  issued_at       timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (pretax_vnd + vat_vnd = total_vnd),
  CHECK ((status = 'ISSUED') = (invoice_no IS NOT NULL AND invoice_series IS NOT NULL AND issued_on IS NOT NULL AND issued_by IS NOT NULL)),
  UNIQUE (invoice_series, invoice_no)
);
CREATE INDEX invoices_merchant_idx ON invoices (merchant_id, created_at DESC);
CREATE INDEX invoices_pending_idx ON invoices (created_at) WHERE status = 'PENDING';
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON invoices USING (merchant_id = current_merchant_id());
CREATE POLICY platform_admin_read ON invoices FOR SELECT USING (is_platform_admin());
GRANT SELECT ON invoices TO saas_app;

-- Cộng Credit cho một giao dịch đã gắn shop và lập yêu cầu hóa đơn. Dùng nội bộ.
CREATE FUNCTION wallet_credit_tx(p_tx uuid, p_merchant uuid, p_vat numeric, p_ref text, p_note text) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE t platform_bank_transactions; cr bigint; pretax bigint; bal bigint;
BEGIN
  SELECT * INTO t FROM platform_bank_transactions WHERE id = p_tx;
  cr := t.amount / credit_vnd();
  IF cr <= 0 THEN RAISE EXCEPTION 'amount too small' USING ERRCODE = 'CR004'; END IF;
  bal := wallet_post(p_merchant, cr, 'topup', p_ref,
                     'Nạp ' || replace(to_char(t.amount, 'FM999,999,999,999'), ',', '.') || 'đ ' || p_note
                       || CASE WHEN t.amount % credit_vnd() > 0 THEN ' (lẻ ' || t.amount % credit_vnd() || 'đ không quy đổi)' ELSE '' END);
  pretax := CASE WHEN p_vat IS NULL THEN t.amount ELSE round(t.amount * 100 / (100 + p_vat)) END;
  INSERT INTO invoices (merchant_id, bank_tx_id, credits, total_vnd, vat_rate, pretax_vnd, vat_vnd, paid_at)
    VALUES (p_merchant, t.id, cr, t.amount, p_vat, pretax, t.amount - pretax, t.transaction_at);
  RETURN bal;
END $$;
REVOKE ALL ON FUNCTION wallet_credit_tx(uuid, uuid, numeric, text, text) FROM PUBLIC;

-- Webhook nền tảng: như 019, cộng theo tỷ lệ quy đổi và lập yêu cầu hóa đơn. Thuế suất do API truyền từ cấu hình.
DROP FUNCTION wallet_topup(text, text, text, text, bigint, text, text, timestamptz, text[]);
CREATE FUNCTION wallet_topup(p_key text, p_txn text, p_account text, p_expected_account text, p_amount bigint, p_content text,
                             p_reference text, p_at timestamptz, p_codes text[], p_vat numeric) RETURNS text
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
  IF p_amount < credit_vnd() THEN
    UPDATE platform_bank_transactions SET review = 'TOO_SMALL' WHERE id = tx; RETURN 'TOO_SMALL';
  END IF;
  UPDATE platform_bank_transactions SET merchant_id = found_ids[1] WHERE id = tx;
  PERFORM wallet_credit_tx(tx, found_ids[1], p_vat, 'sepay:' || p_account || ':' || p_txn, 'bằng chuyển khoản');
  RETURN 'credited';
END $$;
REVOKE ALL ON FUNCTION wallet_topup(text, text, text, text, bigint, text, text, timestamptz, text[], numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wallet_topup(text, text, text, text, bigint, text, text, timestamptz, text[], numeric) TO saas_app;

DROP FUNCTION platform_assign_topup(uuid, text, text);
CREATE FUNCTION platform_assign_topup(p_tx uuid, p_code text, p_note text, p_vat numeric) RETURNS bigint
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
  UPDATE platform_bank_transactions
    SET merchant_id = w, resolution = 'ASSIGNED', resolved_by = current_user_id(), resolved_at = now(), resolution_note = p_note
    WHERE id = p_tx;
  bal := wallet_credit_tx(p_tx, w, p_vat, 'manual:' || t.id, 'bằng chuyển khoản (đối soát tay)');
  RETURN bal;
END $$;
REVOKE ALL ON FUNCTION platform_assign_topup(uuid, text, text, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_assign_topup(uuid, text, text, numeric) TO saas_app;

-- Ghi số hóa đơn đã xuất trên phần mềm hóa đơn điện tử; chụp lại thông tin người mua lúc đó. Mỗi hóa đơn ghi một lần.
CREATE FUNCTION platform_issue_invoice(p_id uuid, p_series text, p_no text, p_on date) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE i invoices; b billing_profiles;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'not platform admin' USING ERRCODE = '42501'; END IF;
  SELECT * INTO i FROM invoices WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invoice not found' USING ERRCODE = 'P0002'; END IF;
  IF i.status <> 'PENDING' THEN RAISE EXCEPTION 'invoice already issued' USING ERRCODE = 'CR002'; END IF;
  SELECT * INTO b FROM billing_profiles WHERE merchant_id = i.merchant_id;
  UPDATE invoices SET status = 'ISSUED', invoice_series = upper(btrim(p_series)), invoice_no = btrim(p_no), issued_on = p_on,
    issued_by = current_user_id(), issued_at = now(),
    buyer = CASE WHEN b.merchant_id IS NULL THEN NULL
                 ELSE jsonb_build_object('type', b.buyer_type, 'taxCode', b.tax_code, 'name', b.legal_name, 'address', b.address, 'email', b.email) END
    WHERE id = p_id;
END $$;
REVOKE ALL ON FUNCTION platform_issue_invoice(uuid, text, text, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_issue_invoice(uuid, text, text, date) TO saas_app;
