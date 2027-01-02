ALTER TABLE bank_transactions ADD api_txn_id text, ADD bank_time timestamptz,
  ADD backfilled boolean NOT NULL DEFAULT false, ADD order_codes text[], ADD UNIQUE(merchant_id,api_txn_id);
ALTER TABLE platform_bank_transactions ADD api_txn_id text UNIQUE, ADD bank_time timestamptz,
  ADD backfilled boolean NOT NULL DEFAULT false, ADD sub_account text;
CREATE INDEX bank_match ON bank_transactions(merchant_id,amount,(coalesce(bank_time,transaction_at)));
CREATE INDEX platform_bank_match ON platform_bank_transactions(amount,(coalesce(bank_time,transaction_at)));
GRANT UPDATE(api_txn_id,provider_txn_id,account_number) ON bank_transactions TO saas_app;

-- purge_shop_data xóa payment_accounts, khóa tự mất cùng tài khoản.
CREATE TABLE sepay_api (
  merchant_id uuid PRIMARY KEY REFERENCES payment_accounts(merchant_id) ON DELETE CASCADE,
  token_enc text NOT NULL, connected_at timestamptz NOT NULL, checked_until timestamptz,
  next_run_at timestamptz NOT NULL, last_ok_at timestamptz, last_error text, last_error_at timestamptz,
  resume jsonb
);
CREATE INDEX sepay_due ON sepay_api(next_run_at);
ALTER TABLE sepay_api ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON sepay_api USING (merchant_id=current_merchant_id()) WITH CHECK (merchant_id=current_merchant_id());
GRANT SELECT,INSERT,UPDATE,DELETE ON sepay_api TO saas_app;
CREATE FUNCTION due_sepay_merchants(p_at timestamptz) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT merchant_id FROM sepay_api WHERE next_run_at <= p_at ORDER BY next_run_at LIMIT 100
$$;

CREATE TABLE platform_sepay_api (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  token_enc text NOT NULL, connected_at timestamptz NOT NULL, checked_until timestamptz,
  next_run_at timestamptz NOT NULL, last_ok_at timestamptz, last_error text, last_error_at timestamptz,
  resume jsonb
);
ALTER TABLE platform_sepay_api ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON platform_sepay_api FROM PUBLIC,saas_app;

CREATE FUNCTION platform_change_sepay_api(p_enc text,p_hash text,p_at timestamptz) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE bank_id uuid; was_on boolean;
BEGIN
  IF NOT platform_can('bank.manage') OR NOT EXISTS (
    SELECT FROM users WHERE id=current_user_id() AND totp_enabled_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(590,1);
  SELECT id INTO bank_id FROM platform_bank_accounts WHERE disabled_at IS NULL;
  was_on := EXISTS (SELECT FROM platform_sepay_api);
  DELETE FROM platform_secrets WHERE name='sepay_platform_api';
  IF p_enc IS NULL THEN
    DELETE FROM platform_sepay_api;
  ELSE
    IF p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'invalid hash'; END IF;
    INSERT INTO platform_sepay_api(token_enc,connected_at,next_run_at) VALUES(p_enc,p_at,p_at)
      ON CONFLICT(singleton) DO UPDATE SET token_enc=p_enc,next_run_at=p_at,
        resume=NULL,last_error=NULL,last_error_at=NULL,last_ok_at=NULL;
    INSERT INTO platform_secrets(name,value_hash) VALUES('sepay_platform_api',p_hash);
  END IF;
  PERFORM platform_log('bank.edit','bank',coalesce(bank_id,'00000000-0000-0000-0000-000000000000'::uuid),'SePay API',NULL,
    jsonb_build_object('autoCheck',was_on),jsonb_build_object('autoCheck',p_enc IS NOT NULL),
    CASE WHEN p_enc IS NULL THEN 'Tắt tự tìm khoản bị sót' ELSE 'Cài khóa tự tìm khoản bị sót' END);
END $$;
CREATE FUNCTION platform_sepay_api_status() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT platform_can('bank.manage') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  RETURN (SELECT jsonb_build_object('last_ok_at',last_ok_at,'last_error',last_error,'last_error_at',last_error_at) FROM platform_sepay_api);
END $$;
CREATE FUNCTION claim_platform_sepay(p_at timestamptz) RETURNS SETOF platform_sepay_api
  LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
  UPDATE platform_sepay_api SET next_run_at=p_at+interval '15 minutes'
    WHERE singleton IN (SELECT singleton FROM platform_sepay_api WHERE next_run_at<=p_at FOR UPDATE SKIP LOCKED)
    RETURNING *
$$;
CREATE FUNCTION finish_platform_sepay(p_enc text,p_at timestamptz,p_until timestamptz,p_error text,p_resume jsonb,p_next timestamptz)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
  UPDATE platform_sepay_api SET checked_until=p_until,resume=p_resume,next_run_at=p_next,
    last_ok_at=CASE WHEN p_error IS NULL THEN p_at ELSE last_ok_at END,
    last_error=p_error,last_error_at=CASE WHEN p_error IS NOT NULL THEN p_at END WHERE token_enc=p_enc
$$;
REVOKE ALL ON FUNCTION due_sepay_merchants(timestamptz),platform_change_sepay_api(text,text,timestamptz),
  platform_sepay_api_status(),claim_platform_sepay(timestamptz),finish_platform_sepay(text,timestamptz,timestamptz,text,jsonb,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION due_sepay_merchants(timestamptz),platform_change_sepay_api(text,text,timestamptz),
  platform_sepay_api_status(),claim_platform_sepay(timestamptz),finish_platform_sepay(text,timestamptz,timestamptz,text,jsonb,timestamptz) TO saas_app;

-- Cả hai đầu vào đều phải chứng minh khóa trước khi vào lõi này.
CREATE FUNCTION wallet_topup_core(p_txn text,p_account text,p_expected_account text,p_amount bigint,p_content text,
  p_reference text,p_at timestamptz,p_codes text[],p_vat numeric,retired boolean,p_va text,p_time timestamptz,p_api text,p_exact boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE tx uuid; found_ids uuid[]; verdict boolean;
BEGIN
  IF p_amount <= 0 THEN RETURN 'ignored'; END IF;
  PERFORM pg_advisory_xact_lock(44,1);
  SELECT confirmed INTO verdict FROM platform_bank_transactions
    WHERE CASE WHEN p_api IS NULL THEN account_number=p_account AND provider_txn_id=p_txn ELSE api_txn_id=p_api END;
  IF FOUND THEN RETURN CASE WHEN verdict IS DISTINCT FROM false THEN 'duplicate_credited' ELSE 'duplicate' END; END IF;

  SELECT id,confirmed INTO tx,verdict FROM platform_bank_transactions
    WHERE amount=p_amount AND coalesce(bank_time,transaction_at) BETWEEN p_time-interval '24 hours' AND p_time+interval '24 hours'
      AND (coalesce(bank_time,transaction_at)=p_time OR reference_code=nullif(p_reference,''))
      AND ARRAY[upper(account_number),upper(sub_account)] && ARRAY[upper(p_account),upper(p_va)]
      AND topup_codes @> p_codes AND topup_codes <@ p_codes
      AND CASE WHEN p_api IS NULL THEN backfilled AND provider_txn_id LIKE 'api:%' ELSE api_txn_id IS NULL END
      AND (NOT p_exact OR (coalesce(bank_time,transaction_at)=p_time AND reference_code IS NOT DISTINCT FROM p_reference AND content=p_content))
    ORDER BY (coalesce(bank_time,transaction_at)=p_time AND reference_code IS NOT DISTINCT FROM p_reference AND content=p_content) DESC,id LIMIT 1;
  IF FOUND THEN
    IF p_api IS NULL THEN
      UPDATE platform_bank_transactions SET provider_txn_id=p_txn,account_number=p_account WHERE id=tx;
    ELSE
      UPDATE platform_bank_transactions SET api_txn_id=p_api WHERE id=tx;
    END IF;
    RETURN CASE WHEN verdict IS DISTINCT FROM false THEN 'duplicate_credited' ELSE 'duplicate' END;
  END IF;
  IF p_exact THEN RETURN 'pending'; END IF;
  INSERT INTO platform_bank_transactions(provider_txn_id,account_number,amount,content,reference_code,transaction_at,topup_codes,confirmed,
    sub_account,bank_time,api_txn_id,backfilled)
    VALUES(p_txn,p_account,p_amount,p_content,p_reference,p_at,coalesce(p_codes,'{}'),false,p_va,p_time,p_api,p_api IS NOT NULL)
    RETURNING id INTO tx;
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
REVOKE ALL ON FUNCTION wallet_topup_core(text,text,text,bigint,text,text,timestamptz,text[],numeric,boolean,text,timestamptz,text,boolean) FROM PUBLIC,saas_app;

CREATE FUNCTION wallet_webhook(p_key text,p_txn text,p_account text,p_expected_account text,p_amount bigint,p_content text,
  p_reference text,p_at timestamptz,p_codes text[],p_vat numeric,p_va text,p_time timestamptz) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE
  key_hash text := encode(sha256(convert_to('sepay-webhook:v1:' || coalesce(p_key, ''), 'UTF8')), 'hex');
  retired boolean := wallet_retired_key(key_hash);
BEGIN
  IF NOT retired AND NOT EXISTS (SELECT 1 FROM platform_secrets WHERE name = 'sepay_platform_webhook' AND value_hash = key_hash) THEN
    RAISE EXCEPTION 'bad webhook key' USING ERRCODE = '28000';
  END IF;
  RETURN wallet_topup_core(p_txn,p_account,p_expected_account,p_amount,p_content,p_reference,p_at,p_codes,p_vat,retired,p_va,p_time,NULL,false);
END $$;
CREATE OR REPLACE FUNCTION wallet_topup(p_key text,p_txn text,p_account text,p_expected_account text,p_amount bigint,p_content text,
  p_reference text,p_at timestamptz,p_codes text[],p_vat numeric) RETURNS text
  LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT wallet_webhook($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULL,$8)
$$;
CREATE FUNCTION wallet_backfill(p_token text,p_api text,p_account text,p_expected_account text,p_amount bigint,p_content text,
  p_reference text,p_time timestamptz,p_codes text[],p_vat numeric,p_va text,p_exact boolean) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT FROM platform_secrets WHERE name='sepay_platform_api'
    AND value_hash=encode(sha256(convert_to('sepay-api:v1:'||p_token,'UTF8')),'hex')) THEN
    RAISE EXCEPTION 'bad api token' USING ERRCODE='28000';
  END IF;
  IF p_expected_account IS DISTINCT FROM p_account AND NOT EXISTS (
    SELECT FROM platform_bank_accounts WHERE ARRAY[upper(account_number),upper(va_number)] && ARRAY[upper(p_account),upper(p_va)]
  ) THEN RETURN 'ignored'; END IF;
  RETURN wallet_topup_core('api:'||p_api,p_account,p_expected_account,p_amount,p_content,p_reference,least(p_time,clock_timestamp()),
    p_codes,p_vat,false,p_va,p_time,p_api,p_exact);
END $$;
REVOKE ALL ON FUNCTION wallet_webhook(text,text,text,text,bigint,text,text,timestamptz,text[],numeric,text,timestamptz),
  wallet_backfill(text,text,text,text,bigint,text,text,timestamptz,text[],numeric,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wallet_webhook(text,text,text,text,bigint,text,text,timestamptz,text[],numeric,text,timestamptz),
  wallet_backfill(text,text,text,text,bigint,text,text,timestamptz,text[],numeric,text,boolean) TO saas_app;
