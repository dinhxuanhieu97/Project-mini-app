-- 004: danh mục và sản phẩm — dùng chung content_items, thêm quan hệ cha.
--   danh mục.parent_id  → danh mục gốc (tối đa 2 cấp, API kiểm)
--   sản phẩm.parent_id  → danh mục chứa nó

ALTER TABLE content_items DROP CONSTRAINT content_items_kind_check;
ALTER TABLE content_items ADD CONSTRAINT content_items_kind_check
  CHECK (kind IN ('banner', 'service', 'promotion', 'post', 'category', 'product'));

ALTER TABLE content_items ADD COLUMN parent_id uuid;
ALTER TABLE content_items ADD CONSTRAINT content_items_id_merchant_key UNIQUE (id, merchant_id);
-- FK kép: chỉ gắn được vào mục của chính shop. Không CASCADE: danh mục còn con thì không xóa được.
ALTER TABLE content_items ADD CONSTRAINT content_items_parent_fk
  FOREIGN KEY (parent_id, merchant_id) REFERENCES content_items (id, merchant_id);
ALTER TABLE content_items ADD CONSTRAINT content_items_parent_kind_check
  CHECK (parent_id IS NULL OR (kind IN ('category', 'product') AND parent_id <> id));
CREATE INDEX content_items_parent_idx ON content_items (merchant_id, parent_id);
