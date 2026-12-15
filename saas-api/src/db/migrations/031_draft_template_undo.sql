-- 031: đổi mẫu cho cửa hàng đang có (S169). Giữ một bản giao diện trước khi đổi để quay lại được.
-- undo_config NULL = không có gì để quay lại. Nằm trong app_drafts nên dùng chung RLS và bị xóa cùng bản nháp.
ALTER TABLE app_drafts
  ADD COLUMN undo_config jsonb,
  ADD COLUMN undo_template_id text CHECK (undo_template_id ~ '^[a-z0-9-]{1,40}$');
