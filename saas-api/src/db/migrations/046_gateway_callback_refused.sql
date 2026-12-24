-- 046: nhận ra khóa nhận lời báo tiền của shop bị sai (S438). 045 thuộc phần mã giảm giá, hai file không phụ thuộc nhau.
-- Lời báo sai chữ ký cho khoản đang chờ; dùng để hỏi lại cổng sớm hơn.
ALTER TABLE payment_intents ADD COLUMN callback_refused_at timestamptz;
-- Cổng xác nhận khoản đó đã trả thật, tức khóa của shop sai. Có lời báo đúng thì xóa.
ALTER TABLE payment_gateways ADD COLUMN callback_rejected_at timestamptz;

GRANT UPDATE (callback_refused_at) ON payment_intents TO saas_app;
GRANT UPDATE (callback_rejected_at) ON payment_gateways TO saas_app;
