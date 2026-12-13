-- 028: gói Miễn phí cho 1 cửa hàng (S177, chủ dự án chốt 13/12). Tài khoản đang có nhiều hơn giữ nguyên, chỉ không tạo thêm.
UPDATE plans SET limits = limits || '{"shops": 1}' WHERE key = 'free';
