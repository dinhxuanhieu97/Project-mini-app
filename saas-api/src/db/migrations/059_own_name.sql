-- S538: sửa họ tên của chính mình. 052 chỉ cho ứng dụng ghi các cột đăng nhập của `users`, nên việc này đi qua hàm:
-- không nhận mã tài khoản, chỉ sửa được người trong ngữ cảnh. Trả lại tên cũ để ghi nhật ký.
CREATE FUNCTION account_rename(p_name text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE old_name text;
BEGIN
  SELECT name INTO STRICT old_name FROM users WHERE id = current_user_id() FOR UPDATE;
  IF btrim(coalesce(p_name, '')) = '' OR length(p_name) > 120 THEN RAISE EXCEPTION 'invalid name' USING ERRCODE = '22023'; END IF;
  UPDATE users SET name = btrim(p_name) WHERE id = current_user_id() AND name IS DISTINCT FROM btrim(p_name);
  RETURN old_name;
END $$;
REVOKE ALL ON FUNCTION account_rename(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION account_rename(text) TO saas_app;
