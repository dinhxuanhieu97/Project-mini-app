-- S590. Quyền riêng của SUPER.
CREATE OR REPLACE FUNCTION platform_can(p_perm text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT current_setting('app.platform', true) IS NOT DISTINCT FROM 'on' AND EXISTS (
    SELECT 1 FROM platform_admins a JOIN users u ON u.id = a.user_id
    WHERE a.user_id = current_user_id() AND u.disabled_at IS NULL
      AND (u.totp_enabled_at IS NOT NULL OR (SELECT NOT s.require_2fa FROM platform_settings s)) AND (
      p_perm IN ('overview.read','customers.read','plans.read','ops.read','money.read','money.settle','money.adjust',
                 'customers.support','customers.lock','customers.reset_2fa','customers.delete','plans.grant','data_requests.manage')
      OR (a.role = 'SUPER' AND p_perm IN ('bank.manage','plans.manage','staff.manage','audit.read','ops.notice'))
    )
  )
$$;

CREATE OR REPLACE FUNCTION platform_log(p_action text, p_type text, p_target uuid, p_label text, p_shop uuid,
                             p_before jsonb, p_after jsonb, p_reason text, p_cli boolean DEFAULT false) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid; email_at_time text; role_at_time text; addr text;
BEGIN
  IF p_cli THEN
    email_at_time := session_user;
    role_at_time := 'CLI';
    addr := coalesce(host(inet_client_addr()), 'local');
  ELSE
    actor := current_user_id();
    SELECT u.email, a.role INTO STRICT email_at_time, role_at_time
      FROM platform_admins a JOIN users u ON u.id = a.user_id WHERE a.user_id = actor FOR SHARE OF a;
    -- Kiểm lại sau khi khóa vai trò để không ghi theo quyền đã bị thu trong lúc chờ khóa.
    IF NOT platform_can(CASE
      WHEN p_action IN ('topup.assign','topup.close','invoice.issue','invoice.revise') THEN 'money.settle'
      WHEN p_action IN ('bank.add','bank.edit','bank.disable') THEN 'bank.manage'
      WHEN p_action IN ('staff.add','staff.change','staff.remove','security.require_2fa') THEN 'staff.manage'
      WHEN p_action IN ('auth.login','auth.logout','account.name','account.password','account.session','account.sessions',
                        'account.2fa_on','account.2fa_off','account.recovery_codes') AND p_target=actor THEN 'overview.read'
      WHEN p_action IN ('user.lock','user.unlock','shop.suspend','shop.resume') THEN 'customers.lock'
      WHEN p_action IN ('miniapp.support','user.resend_verification','user.send_password_reset','user.revoke_sessions',
                        'user.note','user.rename','user.request_email','user.resend_email','user.cancel_email') THEN 'customers.support'
      WHEN p_action='feature.set' THEN 'plans.grant'
      WHEN p_action='user.delete' THEN 'customers.delete'
      WHEN p_action='user.reset_2fa' THEN 'customers.reset_2fa'
    END) THEN
      RAISE EXCEPTION 'not platform admin' USING ERRCODE='42501';
    END IF;
    addr := coalesce(nullif(current_setting('app.ip', true), ''), 'unknown');
  END IF;
  INSERT INTO platform_audit_log(actor_id, actor_email, actor_role, action, target_type, target_id,
                                 target_label, merchant_id, before, after, reason, ip)
    VALUES (actor, email_at_time, role_at_time, p_action, p_type, p_target, p_label, p_shop,
            p_before, p_after, btrim(p_reason), addr);
END $$;

-- Chỉ giữ dạng băm của khóa đang dùng trong platform_secrets. Không có khóa trong lịch sử.
CREATE TABLE platform_bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_code text NOT NULL,
  account_number text NOT NULL,
  account_name text NOT NULL,
  va_number text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  disabled_at timestamptz
);
CREATE UNIQUE INDEX platform_bank_one_active ON platform_bank_accounts ((true)) WHERE disabled_at IS NULL;
ALTER TABLE platform_bank_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON platform_bank_accounts FROM PUBLIC, saas_app;

-- Không trả mã băm cho saas_app. Ví chỉ cần thông tin chuyển khoản và kết quả kiểm khóa.
CREATE FUNCTION wallet_bank(p_hash text) RETURNS TABLE(
  managed boolean, "bankCode" text, "accountNumber" text, "accountName" text, "vaNumber" text, verified boolean
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform_bank_accounts), a.bank_code, a.account_number, a.account_name, a.va_number,
    EXISTS (SELECT FROM platform_secrets WHERE name='sepay_platform_webhook' AND value_hash=p_hash)
  FROM (VALUES (1)) v(n) LEFT JOIN platform_bank_accounts a ON a.disabled_at IS NULL
$$;

CREATE FUNCTION platform_banks() RETURNS TABLE(
  id uuid, "bankCode" text, "accountNumber" text, "accountName" text, "vaNumber" text, "disabledAt" timestamptz
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT platform_can('bank.manage') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  RETURN QUERY SELECT b.id, b.bank_code, b.account_number, b.account_name, b.va_number, b.disabled_at
    FROM platform_bank_accounts b ORDER BY b.disabled_at DESC NULLS FIRST, b.created_at DESC;
END $$;

-- Mọi lần sửa tạo phiên bản mới. ID của bản đang xem ngăn sửa/khóa nhầm sau một thay đổi đồng thời.
CREATE FUNCTION platform_change_bank(p_action text, p_id text, p_account jsonb, p_hash text, p_reason text, p_env jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE prev platform_bank_accounts; dest platform_bank_accounts; old_data jsonb;
BEGIN
  IF NOT platform_can('bank.manage') OR NOT EXISTS (
    SELECT FROM users WHERE id=current_user_id() AND totp_enabled_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('add','edit','disable') THEN RAISE EXCEPTION 'invalid action'; END IF;

  PERFORM pg_advisory_xact_lock(590,1);
  IF NOT EXISTS (SELECT FROM platform_bank_accounts) AND p_env IS NOT NULL THEN
    IF p_action <> 'add' AND p_id IS DISTINCT FROM 'env' THEN RAISE EXCEPTION 'stale' USING ERRCODE='P0002'; END IF;
    INSERT INTO platform_bank_accounts(bank_code,account_number,account_name,va_number)
      VALUES(p_env->>'bankCode',p_env->>'accountNumber',p_env->>'accountName',p_env->>'vaNumber') RETURNING * INTO prev;
  ELSE
    SELECT * INTO prev FROM platform_bank_accounts WHERE disabled_at IS NULL;
    IF p_action <> 'add' AND (prev.id IS NULL OR p_id IS DISTINCT FROM prev.id::text) THEN
      RAISE EXCEPTION 'stale' USING ERRCODE='P0002';
    END IF;
  END IF;

  IF prev.id IS NOT NULL THEN
    old_data := to_jsonb(prev);
    UPDATE platform_bank_accounts SET disabled_at=clock_timestamp() WHERE id=prev.id RETURNING * INTO dest;
  END IF;
  IF p_action='disable' THEN
    DELETE FROM platform_secrets WHERE name='sepay_platform_webhook';
  ELSE
    IF p_hash IS NOT NULL AND p_hash ~ '^[0-9a-f]{64}$' THEN
      INSERT INTO platform_secrets(name,value_hash) VALUES('sepay_platform_webhook',p_hash)
        ON CONFLICT(name) DO UPDATE SET value_hash=excluded.value_hash, updated_at=clock_timestamp();
    ELSIF p_action <> 'edit' OR p_hash IS NOT NULL OR NOT EXISTS (
      SELECT FROM platform_secrets WHERE name='sepay_platform_webhook'
    ) THEN RAISE EXCEPTION 'missing key' USING ERRCODE='22023';
    END IF;
    INSERT INTO platform_bank_accounts(bank_code,account_number,account_name,va_number)
      VALUES(p_account->>'bankCode',p_account->>'accountNumber',p_account->>'accountName',p_account->>'vaNumber')
      RETURNING * INTO dest;
  END IF;
  PERFORM platform_log('bank.' || p_action,'bank',dest.id,dest.bank_code,NULL,old_data,to_jsonb(dest),p_reason);
END $$;

REVOKE ALL ON FUNCTION wallet_bank(text), platform_banks(), platform_change_bank(text,text,jsonb,text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wallet_bank(text), platform_banks(), platform_change_bank(text,text,jsonb,text,text,jsonb) TO saas_app;
