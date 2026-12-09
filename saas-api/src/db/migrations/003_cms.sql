-- 003: CMS tối thiểu — ảnh tải lên và nội dung (banner, dịch vụ, ưu đãi, tin tức).

CREATE TABLE media (
  id            uuid PRIMARY KEY,
  merchant_id   uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  content_type  text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes    integer NOT NULL CHECK (size_bytes > 0),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, merchant_id)
);
CREATE INDEX media_merchant_idx ON media (merchant_id);

CREATE TABLE content_items (
  id           uuid PRIMARY KEY,
  merchant_id  uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('banner', 'service', 'promotion', 'post')),
  title        text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  data         jsonb NOT NULL,
  image_id     uuid,
  sort_order   integer NOT NULL DEFAULT 0,
  visible      boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  -- FK kép: nội dung chỉ dùng được ảnh của chính shop đó.
  FOREIGN KEY (image_id, merchant_id) REFERENCES media (id, merchant_id)
);
CREATE INDEX content_items_list_idx ON content_items (merchant_id, kind, sort_order, created_at);

ALTER TABLE media ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON media
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY merchant_isolation ON content_items
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());

GRANT SELECT, INSERT, DELETE ON media TO saas_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON content_items TO saas_app;
