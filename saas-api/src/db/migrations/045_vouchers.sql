-- 045: mã giảm giá (S195, BR-029). 043 và 044 thuộc phần MoMo và mua tiện ích, ba file không phụ thuộc nhau.
CREATE TABLE vouchers (
  id                 uuid PRIMARY KEY,
  merchant_id        uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  code               text NOT NULL CHECK (code ~ '^[A-Z0-9]{4,20}$'),
  name               text NOT NULL DEFAULT '' CHECK (char_length(name) <= 60),
  type               text NOT NULL CHECK (type IN ('percent', 'amount', 'freeship')),
  value              bigint NOT NULL,
  max_discount       bigint CHECK (max_discount > 0),
  min_subtotal       bigint NOT NULL DEFAULT 0 CHECK (min_subtotal >= 0),
  starts_at          timestamptz NOT NULL,
  ends_at            timestamptz NOT NULL,
  total_limit        int CHECK (total_limit > 0),
  per_customer_limit int NOT NULL DEFAULT 1 CHECK (per_customer_limit BETWEEN 1 AND 99),
  listed             boolean NOT NULL DEFAULT true,
  stopped_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, code),
  UNIQUE (id, merchant_id),
  CONSTRAINT vouchers_time_order CHECK (ends_at > starts_at),
  CONSTRAINT vouchers_value_range CHECK (CASE type WHEN 'percent' THEN value BETWEEN 1 AND 100 WHEN 'amount' THEN value > 0 ELSE value = 0 END),
  CONSTRAINT vouchers_cap_percent_only CHECK (max_discount IS NULL OR type = 'percent')
);

-- Mỗi dòng là một lượt dùng. Hủy đơn thì ghi released_at để trả lượt, không xóa dòng.
CREATE TABLE voucher_redemptions (
  order_id    uuid PRIMARY KEY,
  merchant_id uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  voucher_id  uuid NOT NULL,
  customer_id uuid NOT NULL,
  amount      bigint NOT NULL CHECK (amount >= 0), -- tiền khách được bớt; mã miễn phí giao là phần phí giao đã bỏ
  created_at  timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz,
  FOREIGN KEY (order_id, merchant_id) REFERENCES orders (id, merchant_id),
  FOREIGN KEY (voucher_id, merchant_id) REFERENCES vouchers (id, merchant_id),
  FOREIGN KEY (customer_id, merchant_id) REFERENCES customers (id, merchant_id)
);
CREATE INDEX voucher_redemptions_voucher_idx ON voucher_redemptions (voucher_id, customer_id);

-- Chép lúc đặt: đơn giữ nguyên dù mã đổi tên hay bị dừng.
ALTER TABLE orders ADD COLUMN voucher_code text;

ALTER TABLE vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE voucher_redemptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON vouchers
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY merchant_isolation ON voucher_redemptions
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
GRANT SELECT, INSERT, UPDATE ON vouchers TO saas_app;
GRANT SELECT, INSERT ON voucher_redemptions TO saas_app;
GRANT UPDATE (released_at) ON voucher_redemptions TO saas_app;

-- Như 042, thêm mã giảm giá và lượt dùng vào quy trình hủy dữ liệu cửa hàng.
CREATE OR REPLACE FUNCTION purge_shop_data(p_merchant uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM merchants WHERE id = p_merchant AND status = 'deleted' AND purged_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'shop is not waiting to be purged' USING ERRCODE = 'P0002'; END IF;

  DELETE FROM alert_events WHERE merchant_id = p_merchant;
  DELETE FROM alert_settings WHERE merchant_id = p_merchant;
  DELETE FROM dossiers WHERE merchant_id = p_merchant;
  DELETE FROM feedback_tickets WHERE merchant_id = p_merchant;
  DELETE FROM feedback_settings WHERE merchant_id = p_merchant;
  DELETE FROM payment_actions WHERE merchant_id = p_merchant; -- trước giao dịch và đơn vì trỏ tới hai bảng đó
  DELETE FROM bank_transactions WHERE merchant_id = p_merchant;
  DELETE FROM payment_intents WHERE merchant_id = p_merchant; -- trước đơn và cổng vì trỏ tới hai bảng đó
  DELETE FROM payment_gateways WHERE merchant_id = p_merchant;
  DELETE FROM voucher_redemptions WHERE merchant_id = p_merchant; -- trước đơn và khách vì trỏ tới hai bảng đó
  DELETE FROM vouchers WHERE merchant_id = p_merchant;
  DELETE FROM order_items WHERE merchant_id = p_merchant;
  DELETE FROM orders WHERE merchant_id = p_merchant;
  DELETE FROM bookings WHERE merchant_id = p_merchant;
  DELETE FROM customers WHERE merchant_id = p_merchant; -- sau đơn và lịch vì hai bảng đó trỏ tới
  DELETE FROM booking_staff WHERE merchant_id = p_merchant;
  DELETE FROM booking_settings WHERE merchant_id = p_merchant;
  DELETE FROM stock_levels WHERE merchant_id = p_merchant;
  DELETE FROM content_items WHERE merchant_id = p_merchant;
  DELETE FROM shop_profiles WHERE merchant_id = p_merchant;
  DELETE FROM setup_preferences WHERE merchant_id = p_merchant;
  DELETE FROM shipping_settings WHERE merchant_id = p_merchant;
  DELETE FROM media WHERE merchant_id = p_merchant;
  DELETE FROM payment_account_history WHERE merchant_id = p_merchant;
  DELETE FROM sepay_status WHERE merchant_id = p_merchant;
  DELETE FROM payment_accounts WHERE merchant_id = p_merchant;
  DELETE FROM apps WHERE merchant_id = p_merchant; -- kéo theo bản nháp và bản phát hành
  DELETE FROM entitlements WHERE merchant_id = p_merchant;
  DELETE FROM plan_reminders WHERE merchant_id = p_merchant;
  DELETE FROM merchant_invites WHERE merchant_id = p_merchant;
  DELETE FROM merchant_members WHERE merchant_id = p_merchant;

  UPDATE merchants SET purged_at = now() WHERE id = p_merchant;
END $$;
