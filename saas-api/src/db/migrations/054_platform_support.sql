-- BR-A04, BR-A05, BR-A07. Chỉ cho ghi các sự kiện không đổi dữ liệu quản trị đã biết.
CREATE OR REPLACE FUNCTION platform_note(p_action text, p_type text, p_target uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE addr text;
BEGIN
  IF p_type IS DISTINCT FROM 'user' OR NOT (CASE
    WHEN p_action='auth.login' THEN p_target IS NOT DISTINCT FROM current_user_id() AND platform_can('overview.read')
    WHEN p_action IN ('user.resend_verification','user.send_password_reset') THEN platform_can('customers.support')
    ELSE false END) THEN
    RAISE EXCEPTION 'denied' USING ERRCODE='42501';
  END IF;
  SELECT email INTO STRICT addr FROM users WHERE id=p_target;
  PERFORM platform_log(p_action,p_type,p_target,addr,NULL,NULL,NULL,p_reason);
END $$;

CREATE FUNCTION platform_revoke_sessions(p_user uuid,p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE addr text; n integer;
BEGIN
  IF NOT platform_can('customers.support') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  SELECT email INTO STRICT addr FROM users WHERE id=p_user FOR UPDATE;
  UPDATE auth_sessions SET revoked_at=clock_timestamp() WHERE user_id=p_user AND revoked_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM platform_log('user.revoke_sessions','user',p_user,addr,NULL,
    jsonb_build_object('sessions',n),'{"sessions":0}',p_reason);
END $$;

CREATE FUNCTION platform_reset_2fa(p_user uuid,p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u users;
BEGIN
  IF NOT platform_can('customers.reset_2fa') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  IF p_user=current_user_id() THEN RAISE EXCEPTION 'Hãy tắt xác thực 2 lớp của bạn trong Portal' USING ERRCODE='PA001'; END IF;
  SELECT * INTO STRICT u FROM users WHERE id=p_user FOR UPDATE;
  IF u.totp_enabled_at IS NULL THEN RAISE EXCEPTION 'already off' USING ERRCODE='PA003'; END IF;
  UPDATE users SET totp_secret_enc=NULL,totp_pending_enc=NULL,totp_enabled_at=NULL,totp_last_step=NULL WHERE id=p_user;
  DELETE FROM recovery_codes WHERE user_id=p_user;
  UPDATE auth_sessions SET revoked_at=clock_timestamp() WHERE user_id=p_user AND revoked_at IS NULL;
  INSERT INTO security_events(user_id,action,ip) VALUES(p_user,'totp_disabled',left(current_setting('app.ip',true),64));
  PERFORM platform_log('user.reset_2fa','user',p_user,u.email,NULL,'{"twoFactor":true}','{"twoFactor":false}',p_reason);
END $$;
REVOKE ALL ON FUNCTION platform_revoke_sessions(uuid,text), platform_reset_2fa(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_revoke_sessions(uuid,text), platform_reset_2fa(uuid,text) TO saas_app;
