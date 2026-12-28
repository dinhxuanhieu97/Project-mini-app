-- BR-A07. Khóa quản trị độc lập với bộ đếm đăng nhập sai.
ALTER TABLE users ADD COLUMN disabled_at timestamptz, ADD COLUMN disabled_reason text,
  ADD COLUMN disabled_by uuid REFERENCES users(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION platform_can(p_perm text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT current_setting('app.platform', true) IS NOT DISTINCT FROM 'on' AND EXISTS (
    SELECT 1 FROM platform_admins a JOIN users u ON u.id = a.user_id
    WHERE a.user_id = current_user_id() AND u.disabled_at IS NULL
      AND (u.totp_enabled_at IS NOT NULL OR (SELECT NOT s.require_2fa FROM platform_settings s)) AND (
      p_perm IN ('overview.read','customers.read','plans.read','ops.read','money.read','money.settle','money.adjust',
                 'customers.support','customers.lock','plans.grant','data_requests.manage')
      OR (a.role = 'SUPER' AND p_perm IN ('customers.reset_2fa','plans.manage','staff.manage','audit.read','ops.notice'))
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
      WHEN p_action IN ('staff.add','staff.change','staff.remove','security.require_2fa') THEN 'staff.manage'
      WHEN p_action IN ('auth.login','auth.logout','account.name','account.password','account.session','account.sessions',
                        'account.2fa_on','account.2fa_off','account.recovery_codes') AND p_target=actor THEN 'overview.read'
      WHEN p_action IN ('user.lock','user.unlock','shop.suspend','shop.resume') THEN 'customers.lock'
      WHEN p_action IN ('user.resend_verification','user.send_password_reset','user.revoke_sessions') THEN 'customers.support'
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

CREATE OR REPLACE FUNCTION platform_change_staff(p_user uuid, p_role text, p_reason text, p_cli boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u users; prev text; act text;
BEGIN
  IF NOT p_cli AND NOT platform_can('staff.manage') THEN
    RAISE EXCEPTION 'not platform admin' USING ERRCODE = '42501';
  END IF;
  -- Cùng thứ tự khóa với đăng nhập, xoay phiên và tắt 2FA.
  SELECT * INTO u FROM users WHERE id=p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy tài khoản' USING ERRCODE = 'P0002'; END IF;
  -- Tuần tự hóa cả hai cách ghi, kể cả hai lệnh thu SUPER khác nhau.
  PERFORM pg_advisory_xact_lock(511, 1);
  SELECT role INTO prev FROM platform_admins WHERE user_id=p_user;
  IF NOT p_cli THEN
    IF NOT platform_can('staff.manage') THEN RAISE EXCEPTION 'not platform admin' USING ERRCODE = '42501'; END IF;
    IF p_user = current_user_id() OR prev = 'SUPER' OR p_role = 'SUPER' THEN
      RAISE EXCEPTION 'Không thể thay đổi quản trị cao nhất hoặc chính mình' USING ERRCODE = 'PA001';
    END IF;
  ELSIF prev = 'SUPER' AND p_role IS DISTINCT FROM 'SUPER'
    AND NOT EXISTS (SELECT 1 FROM platform_admins WHERE role='SUPER' AND user_id<>p_user) THEN
    RAISE EXCEPTION 'Không thể gỡ quản trị cao nhất cuối cùng' USING ERRCODE = 'PA001';
  END IF;
  IF p_role IS NULL THEN
    IF prev IS NULL THEN RAISE EXCEPTION 'Không tìm thấy thành viên' USING ERRCODE = 'P0002'; END IF;
    DELETE FROM platform_admins WHERE user_id=p_user;
    act := 'staff.remove';
  ELSE
    IF u.disabled_at IS NOT NULL THEN RAISE EXCEPTION 'Mở khóa tài khoản trước khi thêm vào đội' USING ERRCODE='PA002'; END IF;
    IF u.email_verified_at IS NULL THEN RAISE EXCEPTION 'Tài khoản chưa xác minh email' USING ERRCODE = 'PA002'; END IF;
    IF u.password_hash IS NULL THEN RAISE EXCEPTION 'Tài khoản chưa đặt mật khẩu' USING ERRCODE = 'PA002'; END IF;
    IF u.totp_enabled_at IS NULL AND (SELECT require_2fa FROM platform_settings) THEN RAISE EXCEPTION 'Tài khoản chưa bật xác thực 2 lớp' USING ERRCODE = 'PA002'; END IF;
    IF prev = p_role THEN RETURN; END IF;
    INSERT INTO platform_admins(user_id,role,created_by)
      VALUES (p_user,p_role,CASE WHEN NOT p_cli THEN current_user_id() END)
      ON CONFLICT (user_id) DO UPDATE SET role=excluded.role, updated_at=clock_timestamp();
    act := CASE WHEN prev IS NULL THEN 'staff.add' ELSE 'staff.change' END;
  END IF;
  UPDATE auth_sessions SET revoked_at=clock_timestamp() WHERE user_id=p_user AND scope='admin' AND revoked_at IS NULL;
  PERFORM platform_log(act,'staff',p_user,u.email,NULL,
    CASE WHEN prev IS NOT NULL THEN jsonb_build_object('role',prev) END,
    CASE WHEN p_role IS NOT NULL THEN jsonb_build_object('role',p_role) END, p_reason, p_cli);
END $$;

CREATE FUNCTION platform_lock_user(p_user uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u users;
BEGIN
  IF NOT platform_can('customers.lock') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO STRICT u FROM users WHERE id=p_user FOR UPDATE;
  PERFORM pg_advisory_xact_lock(511, 1);
  IF p_user=current_user_id() OR EXISTS (SELECT FROM platform_admins WHERE user_id=p_user) THEN
    RAISE EXCEPTION 'Gỡ người này khỏi đội trước khi khóa tài khoản' USING ERRCODE='PA001';
  END IF;
  IF u.disabled_at IS NOT NULL THEN RAISE EXCEPTION 'already locked' USING ERRCODE='PA003'; END IF;
  UPDATE users SET disabled_at=clock_timestamp(), disabled_by=current_user_id(), disabled_reason=btrim(p_reason) WHERE id=p_user;
  UPDATE auth_sessions SET revoked_at=clock_timestamp() WHERE user_id=p_user AND revoked_at IS NULL;
  PERFORM platform_log('user.lock','user',p_user,u.email,NULL,'{"disabled":false}','{"disabled":true}',p_reason);
END $$;

CREATE FUNCTION platform_unlock_user(p_user uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u users;
BEGIN
  IF NOT platform_can('customers.lock') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO STRICT u FROM users WHERE id=p_user FOR UPDATE;
  IF u.disabled_at IS NULL THEN RAISE EXCEPTION 'already unlocked' USING ERRCODE='PA003'; END IF;
  UPDATE users SET disabled_at=NULL, disabled_by=NULL, disabled_reason=NULL WHERE id=p_user;
  PERFORM platform_log('user.unlock','user',p_user,u.email,NULL,'{"disabled":true}','{"disabled":false}',p_reason);
END $$;
REVOKE ALL ON FUNCTION platform_lock_user(uuid,text), platform_unlock_user(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_lock_user(uuid,text), platform_unlock_user(uuid,text) TO saas_app;
