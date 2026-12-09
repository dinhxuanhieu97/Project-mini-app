-- 011: kho mẫu (bước 6.1) — ghi lại cửa hàng được tạo từ mẫu nào, để thống kê.
ALTER TABLE apps ADD COLUMN template_id text CHECK (template_id ~ '^[a-z0-9-]{1,40}$');
