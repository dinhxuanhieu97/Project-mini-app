-- S511 A1a, S518. Những người đã có quyền từ 020 thành SUPER.
ALTER TABLE platform_admins
  ADD COLUMN role text NOT NULL DEFAULT 'SUPER' CHECK (role IN ('SUPER','ADMIN')),
  ADD COLUMN created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE platform_admins ALTER COLUMN role DROP DEFAULT;

-- Đúng một dòng. Mất dòng này thì platform_can trả NULL, tức là chặn.
CREATE TABLE platform_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  require_2fa boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX platform_settings_one ON platform_settings ((true));
INSERT INTO platform_settings DEFAULT VALUES;
GRANT SELECT ON platform_settings TO saas_app;

CREATE FUNCTION platform_can(p_perm text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT current_setting('app.platform', true) IS NOT DISTINCT FROM 'on' AND EXISTS (
    SELECT 1 FROM platform_admins a JOIN users u ON u.id = a.user_id
    WHERE a.user_id = current_user_id()
      AND (u.totp_enabled_at IS NOT NULL OR (SELECT NOT s.require_2fa FROM platform_settings s)) AND (
      p_perm IN ('overview.read','customers.read','plans.read','ops.read','money.read','money.settle','money.adjust',
                 'customers.support','customers.lock','plans.grant','data_requests.manage')
      OR (a.role = 'SUPER' AND p_perm IN ('customers.reset_2fa','plans.manage','staff.manage','audit.read','ops.notice'))
    )
  )
$$;
REVOKE ALL ON FUNCTION platform_can(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_can(text) TO saas_app;

ALTER TABLE auth_sessions
  ADD COLUMN scope text NOT NULL DEFAULT 'portal' CHECK (scope IN ('portal','admin')),
  ADD COLUMN absolute_expires_at timestamptz,
  ADD CONSTRAINT session_deadline CHECK (
    (scope = 'portal' AND absolute_expires_at IS NULL) OR
    (scope = 'admin' AND NOT remember AND absolute_expires_at IS NOT NULL AND expires_at <= absolute_expires_at)
  );
REVOKE UPDATE ON auth_sessions FROM saas_app;
GRANT UPDATE (revoked_at, replaced_by) ON auth_sessions TO saas_app;

-- Bản chụp độc lập, không FK: xóa dữ liệu nguồn không được sửa hay xóa lịch sử.
CREATE TABLE platform_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor_id uuid, actor_email text NOT NULL, actor_role text NOT NULL,
  action text NOT NULL, target_type text NOT NULL, target_id uuid NOT NULL, target_label text NOT NULL,
  merchant_id uuid, before jsonb, after jsonb,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 300),
  ip text NOT NULL
);
CREATE INDEX platform_audit_time ON platform_audit_log (created_at DESC, id DESC);
CREATE INDEX platform_audit_actor ON platform_audit_log (actor_id, created_at DESC);
CREATE INDEX platform_audit_shop ON platform_audit_log (merchant_id, created_at DESC);
CREATE INDEX platform_audit_action ON platform_audit_log (action, created_at DESC);
ALTER TABLE platform_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_read ON platform_audit_log FOR SELECT USING (platform_can('audit.read'));
GRANT SELECT ON platform_audit_log TO saas_app;

CREATE FUNCTION platform_audit_immutable() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'platform audit is append-only' USING ERRCODE = '42501';
END $$;
REVOKE ALL ON FUNCTION platform_audit_immutable() FROM PUBLIC;
CREATE TRIGGER platform_audit_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform_audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION platform_audit_immutable();

CREATE FUNCTION platform_log(p_action text, p_type text, p_target uuid, p_label text, p_shop uuid,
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
    IF NOT platform_can(CASE p_type WHEN 'topup' THEN 'money.settle' WHEN 'invoice' THEN 'money.settle'
      WHEN 'staff' THEN 'staff.manage' WHEN 'settings' THEN 'staff.manage' WHEN 'user' THEN 'overview.read' END) THEN
      RAISE EXCEPTION 'not platform admin' USING ERRCODE='42501';
    END IF;
    addr := coalesce(nullif(current_setting('app.ip', true), ''), 'unknown');
  END IF;
  INSERT INTO platform_audit_log(actor_id, actor_email, actor_role, action, target_type, target_id,
                                 target_label, merchant_id, before, after, reason, ip)
    VALUES (actor, email_at_time, role_at_time, p_action, p_type, p_target, p_label, p_shop,
            p_before, p_after, btrim(p_reason), addr);
END $$;
REVOKE ALL ON FUNCTION platform_log(text,text,uuid,text,uuid,jsonb,jsonb,text,boolean) FROM PUBLIC;

CREATE FUNCTION platform_note(p_action text, p_type text, p_target uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF p_action IS DISTINCT FROM 'auth.login' OR p_type IS DISTINCT FROM 'user'
     OR p_target IS DISTINCT FROM current_user_id() OR NOT platform_can('overview.read') THEN
    RAISE EXCEPTION 'not platform admin' USING ERRCODE = '42501';
  END IF;
  PERFORM platform_log(p_action, p_type, p_target, (SELECT email FROM users WHERE id=p_target), NULL, NULL, NULL, p_reason);
END $$;
REVOKE ALL ON FUNCTION platform_note(text,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_note(text,text,uuid,text) TO saas_app;

CREATE FUNCTION platform_logout(p_session uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT platform_can('overview.read') THEN RAISE EXCEPTION 'not platform admin' USING ERRCODE='42501'; END IF;
  UPDATE auth_sessions SET revoked_at=clock_timestamp()
    WHERE id=p_session AND user_id=current_user_id() AND scope='admin' AND revoked_at IS NULL;
  IF FOUND THEN
    PERFORM platform_log('auth.logout','user',current_user_id(),(SELECT email FROM users WHERE id=current_user_id()),
                         NULL,NULL,NULL,'Đăng xuất quản trị');
  END IF;
END $$;
REVOKE ALL ON FUNCTION platform_logout(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_logout(uuid) TO saas_app;

-- Điểm duy nhất ghi đội ngũ. p_cli chỉ truyền từ hàm dành cho chủ DB, không lấy từ biến phiên.
CREATE FUNCTION platform_change_staff(p_user uuid, p_role text, p_reason text, p_cli boolean) RETURNS void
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
REVOKE ALL ON FUNCTION platform_change_staff(uuid,text,text,boolean) FROM PUBLIC;

CREATE FUNCTION platform_set_staff(p_user uuid, p_role text, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT platform_can('staff.manage') OR p_role IS NULL THEN RAISE EXCEPTION 'not platform admin' USING ERRCODE='42501'; END IF;
  PERFORM platform_change_staff(p_user,p_role,p_reason,false);
END $$;
CREATE FUNCTION platform_remove_staff(p_user uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT platform_can('staff.manage') THEN RAISE EXCEPTION 'not platform admin' USING ERRCODE='42501'; END IF;
  PERFORM platform_change_staff(p_user,NULL,p_reason,false);
END $$;
-- Cấp SUPER đầu tiên và cứu hộ bằng tài khoản chủ DB. Không GRANT cho saas_app.
CREATE FUNCTION platform_cli_staff(p_user uuid, p_role text, p_reason text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT platform_change_staff(p_user,p_role,p_reason,true)
$$;
REVOKE ALL ON FUNCTION platform_set_staff(uuid,text,text), platform_remove_staff(uuid,text), platform_cli_staff(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_set_staff(uuid,text,text), platform_remove_staff(uuid,text) TO saas_app;

-- Bật thì người bật phải tự có 2 lớp, để không khóa cả đội ở ngoài. Khóa dòng users trước, cùng thứ tự với tắt 2FA.
CREATE FUNCTION platform_set_require_2fa(p_on boolean, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE has_2fa boolean; s platform_settings;
BEGIN
  IF p_on IS NULL OR NOT platform_can('staff.manage') THEN RAISE EXCEPTION 'not platform admin' USING ERRCODE='42501'; END IF;
  SELECT totp_enabled_at IS NOT NULL INTO has_2fa FROM users WHERE id=current_user_id() FOR UPDATE;
  SELECT * INTO STRICT s FROM platform_settings FOR UPDATE;
  IF p_on AND NOT has_2fa THEN
    RAISE EXCEPTION 'Bạn cần bật xác thực 2 lớp cho chính mình trước' USING ERRCODE='PA002';
  END IF;
  IF s.require_2fa = p_on THEN RETURN; END IF;
  UPDATE platform_settings SET require_2fa=p_on, updated_at=clock_timestamp();
  IF p_on THEN
    UPDATE auth_sessions a SET revoked_at=clock_timestamp() FROM users u
      WHERE u.id=a.user_id AND u.totp_enabled_at IS NULL AND a.scope='admin' AND a.revoked_at IS NULL;
  END IF;
  PERFORM platform_log('security.require_2fa','settings',s.id,'Bắt buộc xác thực 2 lớp',NULL,
    jsonb_build_object('require2fa',s.require_2fa),jsonb_build_object('require2fa',p_on),p_reason);
END $$;
REVOKE ALL ON FUNCTION platform_set_require_2fa(boolean,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_set_require_2fa(boolean,text) TO saas_app;

ALTER POLICY platform_admin_read ON merchants USING (platform_can('customers.read'));
ALTER POLICY platform_admin_read ON wallets USING (platform_can('money.read'));
ALTER POLICY platform_admin_read ON platform_bank_transactions USING (platform_can('money.read'));
ALTER POLICY platform_admin_read ON invoices USING (platform_can('money.read'));
ALTER POLICY platform_admin_read ON billing_profiles USING (platform_can('money.read'));

CREATE OR REPLACE FUNCTION platform_assign_topup(p_tx uuid, p_code text, p_note text, p_vat numeric) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE t platform_bank_transactions; w uuid; bal bigint;
BEGIN
  IF NOT platform_can('money.settle') THEN RAISE EXCEPTION 'not platform admin' USING ERRCODE = '42501'; END IF;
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
  PERFORM platform_log('topup.assign','topup',t.id,t.provider_txn_id,w,
    jsonb_build_object('resolution',t.resolution,'merchantId',t.merchant_id),
    jsonb_build_object('resolution','ASSIGNED','merchantId',w,'credits',t.amount / credit_vnd()),p_note);
  RETURN bal;
END $$;

CREATE OR REPLACE FUNCTION platform_close_topup(p_tx uuid, p_resolution text, p_note text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE t platform_bank_transactions;
BEGIN
  IF NOT platform_can('money.settle') THEN RAISE EXCEPTION 'not platform admin' USING ERRCODE = '42501'; END IF;
  IF p_resolution NOT IN ('REFUNDED', 'IGNORED') THEN RAISE EXCEPTION 'bad resolution' USING ERRCODE = '22023'; END IF;
  SELECT * INTO t FROM platform_bank_transactions WHERE id = p_tx FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'transaction not found' USING ERRCODE = 'P0002'; END IF;
  IF t.merchant_id IS NOT NULL OR t.resolution IS NOT NULL OR t.review IS NULL THEN
    RAISE EXCEPTION 'transaction already handled' USING ERRCODE = 'CR002';
  END IF;
  UPDATE platform_bank_transactions
    SET resolution = p_resolution, resolved_by = current_user_id(), resolved_at = now(), resolution_note = p_note
    WHERE id = p_tx;
  PERFORM platform_log('topup.close','topup',t.id,t.provider_txn_id,NULL,
    jsonb_build_object('resolution',t.resolution),jsonb_build_object('resolution',p_resolution),p_note);
END $$;

CREATE OR REPLACE FUNCTION platform_issue_invoice(p_id uuid, p_series text, p_no text, p_on date) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE i invoices; b billing_profiles;
BEGIN
  IF NOT platform_can('money.settle') THEN RAISE EXCEPTION 'not platform admin' USING ERRCODE = '42501'; END IF;
  SELECT * INTO i FROM invoices WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invoice not found' USING ERRCODE = 'P0002'; END IF;
  IF i.status <> 'PENDING' THEN RAISE EXCEPTION 'invoice already issued' USING ERRCODE = 'CR002'; END IF;
  SELECT * INTO b FROM billing_profiles WHERE merchant_id = i.merchant_id;
  UPDATE invoices SET status = 'ISSUED', invoice_series = upper(btrim(p_series)), invoice_no = btrim(p_no), issued_on = p_on,
    issued_by = current_user_id(), issued_at = now(),
    buyer = CASE WHEN b.merchant_id IS NULL THEN NULL
                 ELSE jsonb_build_object('type', b.buyer_type, 'taxCode', b.tax_code, 'name', b.legal_name, 'address', b.address, 'email', b.email) END
    WHERE id = p_id;
  PERFORM platform_log('invoice.issue','invoice',i.id,upper(btrim(p_series)) || '/' || btrim(p_no),i.merchant_id,
    jsonb_build_object('status',i.status),jsonb_build_object('series',upper(btrim(p_series)),'no',btrim(p_no),'issuedOn',p_on),
    'Ghi số hóa đơn đã xuất');
END $$;

CREATE OR REPLACE FUNCTION platform_revise_invoice(p_id uuid, p_action text, p_series text, p_no text, p_on date, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE i invoices; b billing_profiles; s text := upper(btrim(p_series)); n text := btrim(p_no);
BEGIN
  IF NOT platform_can('money.settle') THEN RAISE EXCEPTION 'not platform admin' USING ERRCODE = '42501'; END IF;
  IF p_action NOT IN ('REPLACED', 'CORRECTED') THEN RAISE EXCEPTION 'bad action' USING ERRCODE = '22023'; END IF;
  SELECT * INTO i FROM invoices WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invoice not found' USING ERRCODE = 'P0002'; END IF;
  IF i.status <> 'ISSUED' THEN RAISE EXCEPTION 'invoice not issued' USING ERRCODE = 'CR005'; END IF;
  IF s = i.invoice_series AND n = i.invoice_no AND (p_action = 'REPLACED' OR p_on = i.issued_on) THEN
    RAISE EXCEPTION 'same number' USING ERRCODE = 'CR006';
  END IF;
  IF p_action = 'REPLACED' AND p_on < i.issued_on THEN RAISE EXCEPTION 'replacement before original' USING ERRCODE = 'CR007'; END IF;
  INSERT INTO invoice_revisions (invoice_id, action, old_series, old_no, old_issued_on, old_buyer, reason, created_by)
    VALUES (i.id, p_action, i.invoice_series, i.invoice_no, i.issued_on, i.buyer, p_reason, current_user_id());
  IF p_action = 'REPLACED' THEN
    SELECT * INTO b FROM billing_profiles WHERE merchant_id = i.merchant_id;
    UPDATE invoices SET buyer = CASE WHEN b.merchant_id IS NULL THEN NULL
                 ELSE jsonb_build_object('type', b.buyer_type, 'taxCode', b.tax_code, 'name', b.legal_name, 'address', b.address, 'email', b.email) END
      WHERE id = p_id;
  END IF;
  UPDATE invoices SET invoice_series = s, invoice_no = n, issued_on = p_on, issued_by = current_user_id(), issued_at = now() WHERE id = p_id;
  PERFORM platform_log('invoice.revise','invoice',i.id,s || '/' || n,i.merchant_id,
    jsonb_build_object('series',i.invoice_series,'no',i.invoice_no,'issuedOn',i.issued_on),
    jsonb_build_object('series',s,'no',n,'issuedOn',p_on,'action',p_action),p_reason);
END $$;
