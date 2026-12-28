-- S546: đội chỉ ĐỀ NGHỊ email đúng, khách mới xác nhận được. saas_app không được ghi email hay pending_email.
ALTER TABLE users ADD COLUMN pending_email text CHECK (pending_email = lower(btrim(pending_email)) AND char_length(pending_email) BETWEEN 3 AND 254);
ALTER TABLE account_tokens DROP CONSTRAINT account_tokens_kind_check;
ALTER TABLE account_tokens ADD CONSTRAINT account_tokens_kind_check CHECK (kind IN ('reset_password','verify_email','change_email'));
ALTER TABLE security_events DROP CONSTRAINT security_events_action_check;
ALTER TABLE security_events ADD CONSTRAINT security_events_action_check CHECK (action IN (
  'totp_enabled', 'totp_disabled', 'recovery_codes_regenerated', 'recovery_code_used',
  'member_invited', 'invite_revoked', 'invite_accepted', 'member_role_changed', 'member_removed',
  'shop_deleted', 'shop_restored', 'shop_purged',
  'identity_linked', 'identity_unlinked', 'email_changed'));

-- Email cũ vừa được xác minh (thư xác minh, đặt lại mật khẩu, Google/Facebook) thì đề nghị hết nghĩa.
CREATE FUNCTION users_drop_pending_email() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.email_verified_at IS NOT NULL AND OLD.email_verified_at IS NULL THEN NEW.pending_email := NULL; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION users_drop_pending_email() FROM PUBLIC;
CREATE TRIGGER users_drop_pending_email BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION users_drop_pending_email();

CREATE FUNCTION platform_request_email(p_user uuid, p_email text, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u users;
BEGIN
  IF NOT platform_can('customers.support') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO STRICT u FROM users WHERE id=p_user FOR UPDATE;
  PERFORM pg_advisory_xact_lock(511, 1);
  IF EXISTS (SELECT FROM platform_admins WHERE user_id=p_user) THEN
    RAISE EXCEPTION 'Không sửa email của người trong đội' USING ERRCODE='PA001';
  END IF;
  IF u.disabled_at IS NOT NULL THEN RAISE EXCEPTION 'locked' USING ERRCODE='PA003'; END IF;
  IF u.email_verified_at IS NOT NULL THEN RAISE EXCEPTION 'verified' USING ERRCODE='PA004'; END IF;
  IF EXISTS (SELECT FROM users WHERE email=p_email) THEN RAISE EXCEPTION 'taken' USING ERRCODE='PA005'; END IF;
  UPDATE users SET pending_email=p_email WHERE id=p_user;
  UPDATE account_tokens SET used_at=clock_timestamp() WHERE user_id=p_user AND kind='change_email' AND used_at IS NULL;
  PERFORM platform_log('user.request_email','user',p_user,u.email,NULL,
    jsonb_build_object('email',u.email), jsonb_build_object('pendingEmail',p_email), p_reason);
END $$;

CREATE FUNCTION platform_resend_email(p_user uuid, p_reason text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u users;
BEGIN
  IF NOT platform_can('customers.support') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO STRICT u FROM users WHERE id=p_user FOR UPDATE;
  IF u.pending_email IS NULL OR u.disabled_at IS NOT NULL THEN RAISE EXCEPTION 'no request' USING ERRCODE='PA003'; END IF;
  PERFORM platform_log('user.resend_email','user',p_user,u.email,NULL,NULL,NULL,p_reason);
  RETURN u.pending_email;
END $$;

CREATE FUNCTION platform_cancel_email(p_user uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u users;
BEGIN
  IF NOT platform_can('customers.support') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO STRICT u FROM users WHERE id=p_user FOR UPDATE;
  IF u.pending_email IS NULL THEN RAISE EXCEPTION 'no request' USING ERRCODE='PA003'; END IF;
  UPDATE users SET pending_email=NULL WHERE id=p_user;
  UPDATE account_tokens SET used_at=clock_timestamp() WHERE user_id=p_user AND kind='change_email' AND used_at IS NULL;
  PERFORM platform_log('user.cancel_email','user',p_user,u.email,NULL,
    jsonb_build_object('pendingEmail',u.pending_email), NULL, p_reason);
END $$;

-- Chỉ chạy cho đúng tài khoản trong ngữ cảnh, với mã còn hạn và khớp đề nghị. NULL = liên kết không dùng được.
CREATE FUNCTION account_apply_email(p_hash text, p_now timestamptz, p_ip text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u users; t account_tokens;
BEGIN
  SELECT * INTO u FROM users WHERE id=current_user_id() FOR UPDATE;
  IF NOT FOUND OR u.disabled_at IS NOT NULL OR u.email_verified_at IS NOT NULL OR u.pending_email IS NULL
     OR EXISTS (SELECT FROM platform_admins WHERE user_id=u.id) THEN RETURN NULL; END IF;
  SELECT * INTO t FROM account_tokens WHERE token_hash=p_hash AND kind='change_email' AND user_id=u.id;
  IF NOT FOUND OR t.used_at IS NOT NULL OR t.expires_at<=p_now OR t.email<>u.pending_email THEN RETURN NULL; END IF;
  BEGIN
    UPDATE users SET email=u.pending_email, email_verified_at=p_now, pending_email=NULL WHERE id=u.id;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'taken' USING ERRCODE='PA005';
  END;
  UPDATE account_tokens SET used_at=p_now WHERE user_id=u.id AND used_at IS NULL;
  INSERT INTO security_events(user_id,action,ip) VALUES(u.id,'email_changed',left(p_ip,64));
  RETURN u.pending_email;
END $$;
REVOKE ALL ON FUNCTION platform_request_email(uuid,text,text), platform_resend_email(uuid,text),
  platform_cancel_email(uuid,text), account_apply_email(text,timestamptz,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_request_email(uuid,text,text), platform_resend_email(uuid,text),
  platform_cancel_email(uuid,text), account_apply_email(text,timestamptz,text) TO saas_app;
