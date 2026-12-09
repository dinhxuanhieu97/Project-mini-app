-- 024: xác thực 2 lớp (TOTP) cho tài khoản Portal (S15) và mời / quản lý thành viên shop (S14). Mốc T5.

-- ---------------- 2FA ----------------
-- Bí mật TOTP mã hóa AES-256-GCM bằng khóa dẫn xuất từ SECRET_KEY (SecretBox, nhãn riêng cho 2FA).
-- pending: bí mật vừa tạo ở bước thiết lập, chỉ thành bí mật chính khi người dùng nhập đúng một mã.
-- last_step: bước thời gian của mã đã dùng gần nhất; mã có bước <= last_step bị từ chối (không dùng lại mã).
ALTER TABLE users
  ADD COLUMN totp_secret_enc  text,
  ADD COLUMN totp_pending_enc text,
  ADD COLUMN totp_enabled_at  timestamptz,
  ADD COLUMN totp_last_step   bigint,
  ADD CONSTRAINT users_totp_enabled_has_secret CHECK (totp_enabled_at IS NULL OR totp_secret_enc IS NOT NULL);

-- Mã dự phòng: chỉ lưu băm SHA-256, mỗi mã dùng một lần. Bảng xác thực toàn cục như account_tokens (không RLS, chỉ tầng auth dùng).
CREATE TABLE recovery_codes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code_hash   text NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, code_hash)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON recovery_codes TO saas_app;

-- ---------------- Lời mời thành viên ----------------
CREATE TABLE merchant_invites (
  id           uuid PRIMARY KEY,
  merchant_id  uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  email        text NOT NULL CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254),
  role         text NOT NULL CHECK (role IN ('OWNER', 'ADMIN', 'STAFF')),
  token_hash   text NOT NULL UNIQUE,
  invited_by   uuid REFERENCES users (id) ON DELETE SET NULL,
  expires_at   timestamptz NOT NULL,
  accepted_at  timestamptz,
  accepted_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  revoked_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, merchant_id)
);
-- Mỗi email chỉ một lời mời đang chờ trong một shop.
CREATE UNIQUE INDEX merchant_invites_pending_idx ON merchant_invites (merchant_id, email) WHERE accepted_at IS NULL AND revoked_at IS NULL;

ALTER TABLE merchant_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON merchant_invites
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
GRANT SELECT, INSERT, UPDATE ON merchant_invites TO saas_app;

-- Lúc mở liên kết mời chưa biết shop nào: tra theo mã băm, chỉ trả đúng một lời mời và tên shop.
CREATE FUNCTION invite_by_token(p_hash text)
  RETURNS TABLE (id uuid, merchant_id uuid, merchant_name text, email text, role text, expires_at timestamptz, accepted_at timestamptz, revoked_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT i.id, i.merchant_id, m.name, i.email, i.role, i.expires_at, i.accepted_at, i.revoked_at
  FROM merchant_invites i JOIN merchants m ON m.id = i.merchant_id
  WHERE i.token_hash = p_hash $$;
REVOKE ALL ON FUNCTION invite_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION invite_by_token(text) TO saas_app;

-- ---------------- Nhật ký bảo mật ----------------
-- Chỉ thêm, không sửa, không xóa. merchant_id NULL = việc của riêng tài khoản (bật/tắt 2FA).
CREATE TABLE security_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid REFERENCES users (id) ON DELETE SET NULL,
  merchant_id     uuid REFERENCES merchants (id) ON DELETE CASCADE,
  action          text NOT NULL CHECK (action IN (
                    'totp_enabled', 'totp_disabled', 'recovery_codes_regenerated', 'recovery_code_used',
                    'member_invited', 'invite_revoked', 'invite_accepted', 'member_role_changed', 'member_removed')),
  target_user_id  uuid,
  target_email    text,
  role            text,
  ip              text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX security_events_merchant_idx ON security_events (merchant_id, created_at DESC);
CREATE INDEX security_events_user_idx ON security_events (user_id, created_at DESC);

ALTER TABLE security_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_events_read ON security_events FOR SELECT
  USING (merchant_id = current_merchant_id() OR (merchant_id IS NULL AND user_id = current_user_id()));
CREATE POLICY security_events_insert ON security_events FOR INSERT
  WITH CHECK (merchant_id = current_merchant_id() OR (merchant_id IS NULL AND user_id = current_user_id()));
GRANT SELECT, INSERT ON security_events TO saas_app;
