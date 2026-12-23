-- 043: thêm MoMo vào các cổng thanh toán của shop (ADR-007, bước 2). 042 thuộc phần SePay, hai file không phụ thuộc nhau.
ALTER TABLE orders DROP CONSTRAINT orders_payment_method_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_method_check CHECK (payment_method IN ('cod', 'bank', 'zalopay', 'momo'));

ALTER TABLE payment_gateways DROP CONSTRAINT payment_gateways_provider_check;
ALTER TABLE payment_gateways ADD CONSTRAINT payment_gateways_provider_check CHECK (provider IN ('zalopay', 'momo'));
