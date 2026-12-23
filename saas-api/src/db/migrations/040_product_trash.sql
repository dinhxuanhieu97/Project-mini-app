-- 040: thùng rác sản phẩm (S396). Đang bán = visible, bản nháp = NOT visible, thùng rác = có trashed_at.
-- Mục trong thùng rác luôn NOT visible, nên mọi câu truy vấn phía khách và API bản cũ đều không bán nó.
ALTER TABLE content_items ADD COLUMN trashed_at timestamptz;
ALTER TABLE content_items ADD CONSTRAINT content_items_trash_check
  CHECK (trashed_at IS NULL OR (kind = 'product' AND NOT visible));
