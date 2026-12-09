-- 001: lõi đa tenant — merchants, apps, bản nháp, bản phát hành (ADR-001, ADR-002).
-- Mọi bảng nghiệp vụ có merchant_id và Row-Level Security theo app.merchant_id.

CREATE TABLE merchants (
  id          uuid PRIMARY KEY,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE apps (
  id                    uuid PRIMARY KEY,
  merchant_id           uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  kind                  text NOT NULL CHECK (kind IN ('miniapp', 'website')),
  name                  text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  published_release_id  uuid,
  created_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, merchant_id)
);
CREATE INDEX apps_merchant_idx ON apps (merchant_id);
-- Mỗi merchant một Mini App (giai đoạn đầu).
CREATE UNIQUE INDEX apps_one_miniapp_per_merchant ON apps (merchant_id) WHERE kind = 'miniapp';

CREATE TABLE app_drafts (
  app_id       uuid PRIMARY KEY,
  merchant_id  uuid NOT NULL,
  config       jsonb NOT NULL,
  revision     integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  -- FK kép: bản nháp luôn cùng merchant với app.
  FOREIGN KEY (app_id, merchant_id) REFERENCES apps (id, merchant_id) ON DELETE CASCADE
);

CREATE TABLE app_releases (
  id               uuid PRIMARY KEY,
  app_id           uuid NOT NULL,
  merchant_id      uuid NOT NULL,
  version          integer NOT NULL CHECK (version > 0),
  config           jsonb NOT NULL,
  runtime_version  integer NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (app_id, version),
  UNIQUE (id, app_id, merchant_id),
  FOREIGN KEY (app_id, merchant_id) REFERENCES apps (id, merchant_id) ON DELETE CASCADE
);

-- Bản đang phát hành phải thuộc đúng app và merchant đó.
ALTER TABLE apps
  ADD CONSTRAINT apps_published_release_fk
  FOREIGN KEY (published_release_id, id, merchant_id)
  REFERENCES app_releases (id, app_id, merchant_id)
  DEFERRABLE INITIALLY DEFERRED;

-- ---------------- Row-Level Security ----------------
-- Giá trị thiếu hoặc rỗng → NULL → không khớp hàng nào (đóng mặc định).
CREATE FUNCTION current_merchant_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.merchant_id', true), '')::uuid $$;

ALTER TABLE merchants ENABLE ROW LEVEL SECURITY;
ALTER TABLE apps ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_releases ENABLE ROW LEVEL SECURITY;

CREATE POLICY merchant_isolation ON merchants
  USING (id = current_merchant_id()) WITH CHECK (id = current_merchant_id());
CREATE POLICY merchant_isolation ON apps
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY merchant_isolation ON app_drafts
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY merchant_isolation ON app_releases
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON merchants, apps, app_drafts, app_releases TO saas_app;
GRANT EXECUTE ON FUNCTION current_merchant_id() TO saas_app;
-- Bản phát hành là bất biến: role ứng dụng không được sửa/xóa.
REVOKE UPDATE, DELETE ON app_releases FROM saas_app;
