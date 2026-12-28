-- S538: người trong đội tự quản lý tài khoản của mình ở trang quản trị. Mỗi thay đổi có một dòng nhật ký (BR-A05).

-- Lý do cố định theo thao tác; đối tượng luôn là chính người gọi, không nhận từ tham số.
CREATE FUNCTION platform_account_note(p_action text, p_before jsonb, p_after jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE why text;
BEGIN
  why := CASE p_action
    WHEN 'account.name' THEN 'Sửa họ tên của mình'
    WHEN 'account.password' THEN 'Đổi mật khẩu của mình'
    WHEN 'account.session' THEN 'Đăng xuất một thiết bị của mình'
    WHEN 'account.sessions' THEN 'Đăng xuất các thiết bị khác của mình'
    WHEN 'account.2fa_on' THEN 'Bật xác thực 2 lớp của mình'
    WHEN 'account.2fa_off' THEN 'Tắt xác thực 2 lớp của mình'
    WHEN 'account.recovery_codes' THEN 'Tạo mã dự phòng mới của mình'
  END;
  IF why IS NULL OR NOT platform_can('overview.read') THEN
    RAISE EXCEPTION 'not platform admin' USING ERRCODE = '42501';
  END IF;
  PERFORM platform_log(p_action, 'user', current_user_id(), (SELECT email FROM users WHERE id = current_user_id()),
                       NULL, p_before, p_after, why);
END $$;
REVOKE ALL ON FUNCTION platform_account_note(text,jsonb,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_account_note(text,jsonb,jsonb) TO saas_app;
