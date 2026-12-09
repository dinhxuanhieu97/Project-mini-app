-- 023: quên/đặt lại mật khẩu và xác minh email (T2, S10).
-- Mã gửi qua email chỉ lưu dạng băm SHA-256, dùng một lần, có hạn. Mã gắn với email lúc gửi:
-- đổi email thì mã cũ không xác minh được email mới.

ALTER TABLE users ADD COLUMN email_verified_at timestamptz;

CREATE TABLE account_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('reset_password', 'verify_email')),
  token_hash  text NOT NULL UNIQUE,
  email       text NOT NULL,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX account_tokens_user_idx ON account_tokens (user_id, kind);

-- Cùng nhóm với users/auth_sessions: bảng xác thực toàn cục, tra trước khi biết shop; không bật RLS, chỉ tầng auth dùng.
GRANT SELECT, INSERT, UPDATE ON account_tokens TO saas_app;
