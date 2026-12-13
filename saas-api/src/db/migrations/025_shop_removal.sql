-- 025: chủ shop xóa cửa hàng (xóa mềm) và khôi phục (S170).
-- Trạng thái 'deleted' khác 'active' nên mọi đường công khai đang lọc status = 'active' tự ngừng phục vụ.

ALTER TABLE merchants DROP CONSTRAINT merchants_status_check;
ALTER TABLE merchants ADD CONSTRAINT merchants_status_check CHECK (status IN ('active', 'suspended', 'deleted'));
ALTER TABLE merchants ADD COLUMN deleted_at timestamptz;
ALTER TABLE merchants ADD CONSTRAINT merchants_deleted_at_check CHECK ((status = 'deleted') = (deleted_at IS NOT NULL));

-- Role ứng dụng vẫn không được ghi cột status (015). Hai hàm dưới chỉ cho đúng hai bước chuyển,
-- trên cửa hàng đang đặt trong ngữ cảnh, khi người trong ngữ cảnh là OWNER.
-- 'suspended' (nền tảng tạm ngưng) không đi qua được hai hàm này.
CREATE FUNCTION delete_shop(p_at timestamptz) RETURNS boolean
  LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH done AS (
    UPDATE merchants m SET status = 'deleted', deleted_at = p_at
    WHERE m.id = current_merchant_id() AND m.status = 'active'
      AND EXISTS (SELECT 1 FROM merchant_members mm WHERE mm.merchant_id = m.id AND mm.user_id = current_user_id() AND mm.role = 'OWNER')
    RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM done) $$;

CREATE FUNCTION restore_shop(p_deleted_after timestamptz) RETURNS boolean
  LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH done AS (
    UPDATE merchants m SET status = 'active', deleted_at = NULL
    WHERE m.id = current_merchant_id() AND m.status = 'deleted' AND m.deleted_at > p_deleted_after
      AND EXISTS (SELECT 1 FROM merchant_members mm WHERE mm.merchant_id = m.id AND mm.user_id = current_user_id() AND mm.role = 'OWNER')
    RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM done) $$;

REVOKE ALL ON FUNCTION delete_shop(timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION restore_shop(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION delete_shop(timestamptz), restore_shop(timestamptz) TO saas_app;

-- Lời mời vào cửa hàng đã xóa không còn hiệu lực (xem, nhận, đăng ký kèm lời mời).
CREATE OR REPLACE FUNCTION invite_by_token(p_hash text)
  RETURNS TABLE (id uuid, merchant_id uuid, merchant_name text, email text, role text, expires_at timestamptz, accepted_at timestamptz, revoked_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT i.id, i.merchant_id, m.name, i.email, i.role, i.expires_at, i.accepted_at, i.revoked_at
  FROM merchant_invites i JOIN merchants m ON m.id = i.merchant_id
  WHERE i.token_hash = p_hash AND m.status <> 'deleted' $$;

ALTER TABLE security_events DROP CONSTRAINT security_events_action_check;
ALTER TABLE security_events ADD CONSTRAINT security_events_action_check CHECK (action IN (
  'totp_enabled', 'totp_disabled', 'recovery_codes_regenerated', 'recovery_code_used',
  'member_invited', 'invite_revoked', 'invite_accepted', 'member_role_changed', 'member_removed',
  'shop_deleted', 'shop_restored'));
