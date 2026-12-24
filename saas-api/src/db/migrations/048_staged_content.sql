-- 048: nội dung chờ xuất bản khi đổi mẫu (S169). Chỉ bản xem trước thấy thay đổi; bấm Xuất bản mới áp vào bản khách đang dùng.
-- 'add': dữ liệu demo sẽ hiện khi xuất bản. 'add_hidden': dữ liệu demo chủ shop đã tắt, xuất bản xong vẫn ẩn.
-- 'remove': dữ liệu cũ, khách vẫn thấy cho tới khi xuất bản.
-- Mục 'add' luôn NOT visible, nên mọi câu truy vấn phía khách và API bản cũ đều không thấy nó.
ALTER TABLE content_items ADD COLUMN staged text;
ALTER TABLE content_items ADD CONSTRAINT content_items_staged_check
  CHECK (staged IS NULL OR (trashed_at IS NULL AND (staged = 'remove' OR (staged IN ('add', 'add_hidden') AND NOT visible))));
CREATE INDEX content_items_staged_idx ON content_items (merchant_id) WHERE staged IS NOT NULL;
