-- 032: đăng nhập bằng Google, Facebook và "Ghi nhớ tài khoản" (S279).

-- Tài khoản tạo bằng Google/Facebook chưa có mật khẩu cho tới khi người dùng tự đặt.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

-- Có ghi nhớ: phiên sống nhiều ngày. Không ghi nhớ: phiên ngắn. Giữ nguyên qua mỗi lần làm mới token.
ALTER TABLE auth_sessions ADD COLUMN remember boolean NOT NULL DEFAULT true;

-- Tài khoản ngoài đã nối với tài khoản Portal. Nhận diện bằng `subject` (mã cố định của nhà cung cấp), không bằng email.
-- Bảng xác thực toàn cục như users, recovery_codes: tra trước khi biết shop, không RLS, chỉ tầng auth dùng.
CREATE TABLE user_identities (
  id            uuid PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  provider      text NOT NULL CHECK (provider IN ('google', 'facebook')),
  subject       text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 255),
  email         text CHECK (char_length(email) <= 254),
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_used_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, subject),
  UNIQUE (user_id, provider)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON user_identities TO saas_app;

-- Một lượt đăng nhập đang dở, gắn với trình duyệt đã bắt đầu. Chỉ lưu băm của mã nằm trong cookie HttpOnly.
-- start: đã gửi sang nhà cung cấp. Sau khi quay về: signup (đặt tên cửa hàng), password (nối tài khoản cũ), otp (mã 2FA). done: đã dùng.
CREATE TABLE oauth_flows (
  id              uuid PRIMARY KEY,
  flow_hash       text NOT NULL UNIQUE,
  provider        text NOT NULL CHECK (provider IN ('google', 'facebook')),
  stage           text NOT NULL DEFAULT 'start' CHECK (stage IN ('start', 'signup', 'password', 'otp', 'done')),
  remember        boolean NOT NULL DEFAULT true,
  next_path       text CHECK (char_length(next_path) <= 200),
  -- Nối thêm từ trang Cài đặt: người và phiên đã bắt đầu. NULL = đăng nhập.
  link_user_id    uuid REFERENCES users (id) ON DELETE CASCADE,
  link_session_id uuid,
  -- Điền sau khi nhà cung cấp xác nhận.
  user_id         uuid REFERENCES users (id) ON DELETE CASCADE,
  subject         text CHECK (char_length(subject) <= 255),
  email           text CHECK (char_length(email) <= 254),
  email_trusted   boolean NOT NULL DEFAULT false,
  name            text CHECK (char_length(name) <= 120),
  expires_at      timestamptz NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX oauth_flows_expires_idx ON oauth_flows (expires_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON oauth_flows TO saas_app;

ALTER TABLE security_events DROP CONSTRAINT security_events_action_check;
ALTER TABLE security_events ADD CONSTRAINT security_events_action_check CHECK (action IN (
  'totp_enabled', 'totp_disabled', 'recovery_codes_regenerated', 'recovery_code_used',
  'member_invited', 'invite_revoked', 'invite_accepted', 'member_role_changed', 'member_removed',
  'shop_deleted', 'shop_restored', 'shop_purged',
  'identity_linked', 'identity_unlinked'));
