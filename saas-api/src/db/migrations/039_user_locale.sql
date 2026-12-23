-- Ngôn ngữ của người dùng Portal (ADR-006): dùng cho thư gửi tới họ và khi đăng nhập ở máy khác.
-- Mini App không dùng cột này, khách của cửa hàng luôn thấy tiếng Việt.
ALTER TABLE users ADD COLUMN locale text NOT NULL DEFAULT 'vi'
  CONSTRAINT users_locale_check CHECK (locale IN ('vi', 'en', 'zh-CN'));
