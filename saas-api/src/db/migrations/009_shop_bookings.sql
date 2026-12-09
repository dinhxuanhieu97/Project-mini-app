-- 009: shop tự thêm lịch (khách gọi điện, khách đến trực tiếp). Lịch loại này không bắt buộc số điện thoại.
ALTER TABLE bookings ADD COLUMN source text NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'shop'));
ALTER TABLE bookings ALTER COLUMN customer_phone DROP NOT NULL;
ALTER TABLE bookings ADD CONSTRAINT bookings_online_phone_check CHECK (source = 'shop' OR customer_phone IS NOT NULL);
