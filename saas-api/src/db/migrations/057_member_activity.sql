-- S546: lần dùng gần nhất, ghi chú nội bộ, lịch sử hỗ trợ, sửa họ tên.
ALTER TABLE users ADD COLUMN last_seen_at timestamptz;
UPDATE users u SET last_seen_at = (SELECT max(s.created_at) FROM auth_sessions s WHERE s.user_id=u.id AND s.scope='portal');

-- Không cấp quyền ghi cột: chỉ ghi được cho chính người trong ngữ cảnh, tối đa một lần mỗi ngày (giờ Việt Nam).
CREATE FUNCTION account_seen(p_now timestamptz) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE users SET last_seen_at=p_now WHERE id=current_user_id() AND (last_seen_at IS NULL
    OR (last_seen_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date < (p_now AT TIME ZONE 'Asia/Ho_Chi_Minh')::date);
$$;
REVOKE ALL ON FUNCTION account_seen(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION account_seen(timestamptz) TO saas_app;

CREATE TABLE platform_user_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_id uuid REFERENCES users(id) ON DELETE SET NULL,
  author_name text NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  client_ref uuid NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX platform_user_notes_user ON platform_user_notes (user_id, created_at DESC, id DESC);
ALTER TABLE platform_user_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY platform_notes_read ON platform_user_notes FOR SELECT USING ((SELECT platform_can('customers.read')));
GRANT SELECT ON platform_user_notes TO saas_app;

CREATE INDEX platform_audit_user ON platform_audit_log (target_id, created_at DESC, id DESC) WHERE target_type='user';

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
      WHEN p_action IN ('user.resend_verification','user.send_password_reset','user.revoke_sessions',
                        'user.note','user.rename','user.request_email','user.resend_email','user.cancel_email') THEN 'customers.support'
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

CREATE FUNCTION platform_add_note(p_user uuid, p_body text, p_ref uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE addr text; n platform_user_notes; new_id uuid;
BEGIN
  IF NOT platform_can('customers.support') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  SELECT email INTO STRICT addr FROM users WHERE id=p_user;
  INSERT INTO platform_user_notes(user_id,author_id,author_name,body,client_ref)
    SELECT p_user, id, name, p_body, p_ref FROM users WHERE id=current_user_id()
    ON CONFLICT (client_ref) DO NOTHING RETURNING id INTO new_id;
  IF new_id IS NULL THEN
    SELECT * INTO STRICT n FROM platform_user_notes WHERE client_ref=p_ref;
    IF n.user_id<>p_user OR n.author_id IS DISTINCT FROM current_user_id() OR n.body<>p_body THEN
      RAISE EXCEPTION 'client ref reused' USING ERRCODE='PA003';
    END IF;
    RETURN n.id;
  END IF;
  -- Nhật ký không xóa được, nên không chép nội dung ghi chú vào đó.
  PERFORM platform_log('user.note','user',p_user,addr,NULL,NULL,NULL,'Thêm ghi chú nội bộ');
  RETURN new_id;
END $$;

CREATE FUNCTION platform_user_history(p_user uuid, p_limit integer, p_offset integer)
  RETURNS TABLE(id uuid, "createdAt" timestamptz, action text, actor text, reason text, total bigint)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT platform_can('customers.read') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  RETURN QUERY SELECT l.id, l.created_at, l.action, coalesce(u.name, l.actor_email), l.reason, count(*) OVER ()
    FROM platform_audit_log l LEFT JOIN users u ON u.id=l.actor_id
    WHERE l.target_type='user' AND l.target_id=p_user AND l.action LIKE 'user.%'
    ORDER BY l.created_at DESC, l.id DESC LIMIT p_limit OFFSET p_offset;
END $$;

CREATE FUNCTION platform_rename_user(p_user uuid, p_name text, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u users;
BEGIN
  IF NOT platform_can('customers.support') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO STRICT u FROM users WHERE id=p_user FOR UPDATE;
  PERFORM pg_advisory_xact_lock(511, 1);
  IF EXISTS (SELECT FROM platform_admins WHERE user_id=p_user) THEN
    RAISE EXCEPTION 'Người trong đội tự sửa hồ sơ của mình ở trang Tài khoản' USING ERRCODE='PA001';
  END IF;
  IF p_name IS NULL OR char_length(p_name) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'bad name' USING ERRCODE='22023'; END IF;
  IF u.name=p_name THEN RAISE EXCEPTION 'same name' USING ERRCODE='PA003'; END IF;
  UPDATE users SET name=p_name WHERE id=p_user;
  PERFORM platform_log('user.rename','user',p_user,u.email,NULL,
    jsonb_build_object('name',u.name), jsonb_build_object('name',p_name), p_reason);
END $$;
REVOKE ALL ON FUNCTION platform_add_note(uuid,text,uuid), platform_user_history(uuid,integer,integer),
  platform_rename_user(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_add_note(uuid,text,uuid), platform_user_history(uuid,integer,integer),
  platform_rename_user(uuid,text,text) TO saas_app;
