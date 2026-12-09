-- 002: đăng nhập chủ shop — tài khoản, thành viên shop, phiên đăng nhập (bước 1.1, 1.2).

CREATE TABLE users (
  id             uuid PRIMARY KEY,
  email          text NOT NULL CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254),
  name           text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  password_hash  text NOT NULL,
  failed_logins  integer NOT NULL DEFAULT 0,
  locked_until   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (email);

CREATE TABLE merchant_members (
  merchant_id  uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role         text NOT NULL CHECK (role IN ('OWNER', 'ADMIN', 'STAFF')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (merchant_id, user_id)
);
CREATE INDEX merchant_members_user_idx ON merchant_members (user_id);

-- Phiên đăng nhập: refresh token chỉ lưu dạng băm SHA-256; xoay vòng theo family.
CREATE TABLE auth_sessions (
  id            uuid PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  family_id     uuid NOT NULL,
  refresh_hash  text NOT NULL,
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz,
  replaced_by   uuid,
  user_agent    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_sessions_family_idx ON auth_sessions (family_id);
CREATE INDEX auth_sessions_user_idx ON auth_sessions (user_id);

-- ---------------- RLS ----------------
CREATE FUNCTION current_user_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

ALTER TABLE merchant_members ENABLE ROW LEVEL SECURITY;
-- Đọc: trong shop hiện tại, hoặc các dòng của chính mình (để liệt kê shop của tôi).
CREATE POLICY members_read ON merchant_members FOR SELECT
  USING (merchant_id = current_merchant_id() OR user_id = current_user_id());
CREATE POLICY members_write ON merchant_members FOR INSERT
  WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY members_update ON merchant_members FOR UPDATE
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY members_delete ON merchant_members FOR DELETE
  USING (merchant_id = current_merchant_id());

-- Cho phép đọc tên các shop mà người dùng hiện tại là thành viên.
CREATE POLICY merchant_member_read ON merchants FOR SELECT
  USING (EXISTS (SELECT 1 FROM merchant_members mm WHERE mm.merchant_id = merchants.id AND mm.user_id = current_user_id()));

-- Cho phép liệt kê app (id, tên) của các shop mà người dùng là thành viên. Chỉ ĐỌC.
CREATE POLICY apps_member_read ON apps FOR SELECT
  USING (EXISTS (SELECT 1 FROM merchant_members mm WHERE mm.merchant_id = apps.merchant_id AND mm.user_id = current_user_id()));

-- users/auth_sessions là bảng xác thực toàn cục (tra theo email trước khi biết shop):
-- không bật RLS; chỉ tầng auth truy cập.
GRANT SELECT, INSERT, UPDATE ON users, auth_sessions TO saas_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON merchant_members TO saas_app;
GRANT EXECUTE ON FUNCTION current_user_id() TO saas_app;
