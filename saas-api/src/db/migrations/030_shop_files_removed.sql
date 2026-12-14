-- 030: ghi lại cửa hàng nào đã xóa hẳn nhưng còn chờ dọn thư mục ảnh (S219).
-- 026 đánh dấu purged_at trong cùng giao dịch xóa dữ liệu, còn file nằm ngoài DB: dọn file lỗi thì tác vụ nền
-- trước đây không quay lại nữa. Cột này chỉ được đặt sau khi thư mục ảnh đã xóa xong.

ALTER TABLE merchants ADD COLUMN files_removed_at timestamptz;
ALTER TABLE merchants ADD CONSTRAINT merchants_files_removed_at_check CHECK (files_removed_at IS NULL OR purged_at IS NOT NULL);

-- Cửa hàng xóa hẳn trước migration này cũng được quét lại một lần; xóa thư mục không còn thì không lỗi.
CREATE INDEX merchants_files_pending_idx ON merchants (purged_at) WHERE purged_at IS NOT NULL AND files_removed_at IS NULL;

-- Tác vụ nền: mã cửa hàng còn chờ dọn ảnh, cũ nhất trước.
CREATE FUNCTION pending_shop_files(max_rows integer) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT id FROM merchants WHERE purged_at IS NOT NULL AND files_removed_at IS NULL ORDER BY purged_at LIMIT max_rows $$;

-- Gọi sau khi thư mục ảnh đã xóa xong. Chỉ áp dụng cho cửa hàng đã xóa hẳn.
CREATE FUNCTION mark_shop_files_removed(p_merchant uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ UPDATE merchants SET files_removed_at = now() WHERE id = p_merchant AND purged_at IS NOT NULL AND files_removed_at IS NULL $$;

REVOKE ALL ON FUNCTION pending_shop_files(integer), mark_shop_files_removed(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pending_shop_files(integer), mark_shop_files_removed(uuid) TO saas_app;
