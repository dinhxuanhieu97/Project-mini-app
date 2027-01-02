ALTER TABLE payment_accounts ADD COLUMN webhook_key_enc text;
ALTER TABLE platform_secrets ADD COLUMN webhook_key_enc text;
ALTER TABLE platform_retired_keys ADD COLUMN webhook_key_enc text;

ALTER TABLE sepay_status DROP CONSTRAINT sepay_status_last_error_check,
  ADD CHECK (last_error IN ('BAD_KEY','NEED_NEW_KEY','BAD_DATA','OTHER_ACCOUNT'));
ALTER TABLE platform_sepay_status DROP CONSTRAINT platform_sepay_status_last_error_check,
  ADD CHECK (last_error IN ('BAD_KEY','NEED_NEW_KEY','BAD_DATA','OTHER_ACCOUNT','OLD_KEY'));

-- API cũ chỉ xoay băm. Không giữ bản mã của khóa trước.
CREATE FUNCTION clear_old_webhook_key() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.webhook_key_enc := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER clear_old_webhook_key BEFORE UPDATE OF webhook_key_hash ON payment_accounts
  FOR EACH ROW WHEN (OLD.webhook_key_hash IS DISTINCT FROM NEW.webhook_key_hash
    AND OLD.webhook_key_enc IS NOT DISTINCT FROM NEW.webhook_key_enc)
  EXECUTE FUNCTION clear_old_webhook_key();

-- Không trả băm hay khóa thô.
CREATE FUNCTION wallet_webhook_keys() RETURNS TABLE(retired boolean, sealed text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT false, webhook_key_enc FROM platform_secrets WHERE name='sepay_platform_webhook' AND webhook_key_enc IS NOT NULL
  UNION ALL
  SELECT true, webhook_key_enc FROM platform_retired_keys
    WHERE expires_at > statement_timestamp() AND webhook_key_enc IS NOT NULL
$$;
REVOKE ALL ON FUNCTION wallet_webhook_keys() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wallet_webhook_keys() TO saas_app;

-- Giữ nguyên kiểm quyền, khóa, lịch sử và nhật ký của 069. Chỉ hàm bọc được gọi lõi.
ALTER FUNCTION platform_change_bank(text,text,jsonb,text,text,jsonb,boolean) RENAME TO platform_change_bank_core;
REVOKE ALL ON FUNCTION platform_change_bank_core(text,text,jsonb,text,text,jsonb,boolean) FROM PUBLIC, saas_app;

CREATE FUNCTION platform_change_bank(p_action text, p_id text, p_account jsonb, p_hash text,
  p_reason text, p_env jsonb, p_check_add boolean, p_sealed text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE prev platform_secrets;
BEGIN
  PERFORM pg_advisory_xact_lock(590,1);
  SELECT * INTO prev FROM platform_secrets WHERE name='sepay_platform_webhook';
  -- Lần đầu chuyển từ env sang quản trị, kể cả sửa giữ khóa hoặc ngừng nhận.
  IF NOT EXISTS (SELECT FROM platform_bank_accounts) AND prev.value_hash = p_env->>'keyHash' THEN
    prev.webhook_key_enc := p_env->>'sealed';
  END IF;
  PERFORM platform_change_bank_core(p_action,p_id,p_account,p_hash,p_reason,p_env,p_check_add);
  IF p_action='disable' OR p_hash IS NOT NULL THEN
    UPDATE platform_retired_keys SET webhook_key_enc=prev.webhook_key_enc WHERE value_hash=prev.value_hash;
  END IF;
  UPDATE platform_secrets SET webhook_key_enc=CASE WHEN p_hash IS NULL THEN prev.webhook_key_enc ELSE p_sealed END
    WHERE name='sepay_platform_webhook';
END $$;

CREATE FUNCTION platform_change_bank(p_action text, p_id text, p_account jsonb, p_hash text,
  p_reason text, p_env jsonb, p_check_add boolean)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT platform_change_bank(p_action,p_id,p_account,p_hash,p_reason,p_env,p_check_add,NULL)
$$;
REVOKE ALL ON FUNCTION platform_change_bank(text,text,jsonb,text,text,jsonb,boolean,text),
  platform_change_bank(text,text,jsonb,text,text,jsonb,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_change_bank(text,text,jsonb,text,text,jsonb,boolean,text),
  platform_change_bank(text,text,jsonb,text,text,jsonb,boolean) TO saas_app;
