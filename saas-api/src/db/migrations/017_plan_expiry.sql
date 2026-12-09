-- 017: hạn dùng của gói. NULL = không hết hạn (gói Miễn phí). Hết hạn thì khóa mềm:
-- app khách và đơn hàng vẫn chạy, chỉ khóa sửa Builder/nội dung/ảnh cho đến khi gia hạn.
ALTER TABLE merchants ADD COLUMN plan_expires_at timestamptz;
