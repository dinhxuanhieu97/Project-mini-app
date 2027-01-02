-- NULL là giao dịch cũ đã trả thành công.
ALTER TABLE bank_transactions ADD COLUMN confirmed boolean;
ALTER TABLE platform_bank_transactions ADD COLUMN confirmed boolean;
GRANT UPDATE (confirmed) ON bank_transactions TO saas_app;

CREATE OR REPLACE FUNCTION wallet_topup(p_key text, p_txn text, p_account text, p_expected_account text, p_amount bigint, p_content text,
                             p_reference text, p_at timestamptz, p_codes text[], p_vat numeric) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE tx uuid; found_ids uuid[];
  key_hash text := encode(sha256(convert_to('sepay-webhook:v1:' || coalesce(p_key, ''), 'UTF8')), 'hex');
  retired boolean := wallet_retired_key(key_hash);
BEGIN
  IF NOT retired AND NOT EXISTS (SELECT 1 FROM platform_secrets WHERE name = 'sepay_platform_webhook' AND value_hash = key_hash) THEN
    RAISE EXCEPTION 'bad webhook key' USING ERRCODE = '28000';
  END IF;
  IF p_amount <= 0 THEN RETURN 'ignored'; END IF;
  INSERT INTO platform_bank_transactions (provider_txn_id, account_number, amount, content, reference_code, transaction_at, topup_codes, confirmed)
    VALUES (p_txn, p_account, p_amount, p_content, p_reference, p_at, coalesce(p_codes, '{}'), false)
    ON CONFLICT (account_number, provider_txn_id) DO NOTHING RETURNING id INTO tx;
  IF tx IS NULL THEN
    RETURN (SELECT CASE WHEN confirmed IS DISTINCT FROM false THEN 'duplicate_credited' ELSE 'duplicate' END
            FROM platform_bank_transactions WHERE account_number = p_account AND provider_txn_id = p_txn);
  END IF;
  IF retired OR p_account IS DISTINCT FROM p_expected_account THEN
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
  -- Xóa member có thể đang giữ khóa sau khi ta đọc mã ví. Chờ kết quả trước khi
  -- gán tiền: nếu cửa hàng đã biến mất, vẫn giữ giao dịch cho đội đối soát.
  PERFORM 1 FROM merchants WHERE id=found_ids[1] FOR KEY SHARE;
  IF NOT FOUND THEN
    UPDATE platform_bank_transactions SET review='UNMATCHED' WHERE id=tx;
    RETURN 'UNMATCHED';
  END IF;
  UPDATE platform_bank_transactions SET merchant_id = found_ids[1], confirmed = true WHERE id = tx;
  PERFORM wallet_credit_tx(tx, found_ids[1], p_vat, 'sepay:' || p_account || ':' || p_txn, 'bằng chuyển khoản');
  RETURN 'credited';
END $$;
REVOKE ALL ON FUNCTION wallet_topup(text, text, text, text, bigint, text, text, timestamptz, text[], numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wallet_topup(text, text, text, text, bigint, text, text, timestamptz, text[], numeric) TO saas_app;

CREATE TABLE platform_sepay_status (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  last_ok_at timestamptz,
  last_error_at timestamptz,
  last_error text CHECK (last_error IN ('BAD_KEY','BAD_DATA','OTHER_ACCOUNT','OLD_KEY')),
  -- Giới hạn từng loại kể cả khi lỗi xen kẽ.
  error_times jsonb NOT NULL DEFAULT '{}'
);
INSERT INTO platform_sepay_status DEFAULT VALUES;
ALTER TABLE platform_sepay_status ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON platform_sepay_status FROM PUBLIC, saas_app;

CREATE FUNCTION platform_note_sepay(p_event text, p_at timestamptz) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE since_at timestamptz;
BEGIN
  SELECT created_at INTO since_at FROM platform_bank_accounts WHERE disabled_at IS NULL;
  IF since_at IS NULL THEN
    IF EXISTS (SELECT FROM platform_bank_accounts) THEN RETURN; END IF;
    since_at := '-infinity';
  END IF;
  IF p_at <= since_at OR p_at > clock_timestamp() THEN RETURN; END IF;
  IF p_event = 'ok' THEN
    UPDATE platform_sepay_status SET last_ok_at = p_at WHERE last_ok_at IS NULL OR last_ok_at < p_at;
  ELSE
    UPDATE platform_sepay_status
    SET last_error_at = p_at, last_error = p_event, error_times = error_times || jsonb_build_object(p_event, p_at)
    WHERE (last_error_at IS NULL OR last_error_at < p_at)
      AND (p_event NOT IN ('OTHER_ACCOUNT','OLD_KEY') OR last_ok_at IS NULL OR last_ok_at <= since_at)
      AND coalesce((error_times ->> p_event)::timestamptz, '-infinity') <= greatest(since_at, p_at - interval '1 minute');
  END IF;
END $$;

CREATE FUNCTION platform_read_sepay() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE since_at timestamptz; s platform_sepay_status;
BEGIN
  IF NOT platform_can('bank.manage') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  SELECT created_at INTO since_at FROM platform_bank_accounts WHERE disabled_at IS NULL;
  IF since_at IS NULL AND NOT EXISTS (SELECT FROM platform_bank_accounts) THEN since_at := '-infinity'; END IF;
  SELECT * INTO s FROM platform_sepay_status;
  IF s.last_error_at > since_at AND (s.last_ok_at IS NULL OR s.last_error_at > s.last_ok_at) THEN
    RETURN jsonb_build_object('state','error','at',s.last_error_at,'error',s.last_error);
  ELSIF s.last_ok_at > since_at THEN
    RETURN jsonb_build_object('state','ok','at',s.last_ok_at);
  END IF;
  RETURN '{"state":"waiting"}';
END $$;
REVOKE ALL ON FUNCTION platform_note_sepay(text,timestamptz), platform_read_sepay() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_note_sepay(text,timestamptz), platform_read_sepay() TO saas_app;
