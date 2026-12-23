-- 042: SePay với ngân hàng thật (S427–S430, S45).
-- Số tài khoản ảo (VA), tình trạng nối SePay, và ghi nhận tiền bằng tay có lưu người làm.

-- Một số ngân hàng chỉ báo tiền vào số VA. Có VA thì khách chuyển vào số VA.
-- Số cũ (cả số chính lẫn VA) vẫn ghi ở payment_account_history, mỗi số một dòng.
ALTER TABLE payment_accounts ADD COLUMN va_number text CHECK (va_number ~ '^[0-9A-Za-z]{4,30}$');
ALTER TABLE bank_transactions ADD COLUMN sub_account text CHECK (char_length(sub_account) <= 100);

-- Tách khỏi payment_accounts để mỗi tin SePay không khóa dòng mà lượt đặt đơn đang giữ.
CREATE TABLE sepay_status (
  merchant_id    uuid PRIMARY KEY REFERENCES merchants (id) ON DELETE CASCADE,
  last_ok_at     timestamptz,
  last_error_at  timestamptz,
  last_error     text CHECK (last_error IN ('BAD_KEY', 'BAD_DATA', 'OTHER_ACCOUNT')),
  CHECK ((last_error IS NULL) = (last_error_at IS NULL))
);

-- ALREADY_MARKED: tiền về cho đơn mà cửa hàng đã bấm "Đã nhận tiền"; thường là cùng một khoản.
ALTER TABLE bank_transactions DROP CONSTRAINT bank_transactions_review_check;
ALTER TABLE bank_transactions ADD CONSTRAINT bank_transactions_review_check
  CHECK (review IN ('UNMATCHED', 'AMBIGUOUS', 'OVERPAID', 'ORDER_CLOSED', 'OTHER_ACCOUNT', 'ALREADY_MARKED'));
ALTER TABLE payment_intents DROP CONSTRAINT payment_intents_review_check;
ALTER TABLE payment_intents ADD CONSTRAINT payment_intents_review_check
  CHECK (review IN ('OVERPAID', 'ORDER_CLOSED', 'AMOUNT_MISMATCH', 'ALREADY_MARKED'));

ALTER TABLE bank_transactions ADD UNIQUE (id, merchant_id);
ALTER TABLE payment_intents ADD UNIQUE (id, merchant_id);

-- Việc người của cửa hàng làm với tiền. Không xóa, không sửa; hoàn tác thì ghi ai và lúc nào.
-- ASSIGN: cộng khoản cần kiểm tra vào đơn. DISMISS: đã kiểm tra, không cộng. RECEIVE: đã nhận tiền ngoài hệ thống.
CREATE TABLE payment_actions (
  id                   uuid PRIMARY KEY,
  merchant_id          uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  kind                 text NOT NULL CHECK (kind IN ('ASSIGN', 'DISMISS', 'RECEIVE')),
  bank_transaction_id  uuid,
  payment_intent_id    uuid,
  order_id             uuid,
  amount               bigint CHECK (amount > 0), -- số đã cộng vào đơn
  created_by           uuid NOT NULL REFERENCES users (id),
  created_at           timestamptz NOT NULL DEFAULT clock_timestamp(),
  undone_by            uuid REFERENCES users (id),
  undone_at            timestamptz,
  FOREIGN KEY (bank_transaction_id, merchant_id) REFERENCES bank_transactions (id, merchant_id) ON DELETE CASCADE,
  FOREIGN KEY (payment_intent_id, merchant_id) REFERENCES payment_intents (id, merchant_id) ON DELETE CASCADE,
  FOREIGN KEY (order_id, merchant_id) REFERENCES orders (id, merchant_id) ON DELETE CASCADE,
  CHECK ((undone_by IS NULL) = (undone_at IS NULL)),
  CHECK (CASE kind
    WHEN 'ASSIGN'  THEN bank_transaction_id IS NOT NULL AND payment_intent_id IS NULL AND order_id IS NOT NULL AND amount IS NOT NULL
    WHEN 'DISMISS' THEN num_nonnulls(bank_transaction_id, payment_intent_id) = 1 AND order_id IS NULL AND amount IS NULL
    ELSE num_nonnulls(bank_transaction_id, payment_intent_id) = 0 AND order_id IS NOT NULL AND amount IS NOT NULL
  END)
);
-- Mỗi khoản chỉ có một cách xử lý đang có hiệu lực; mỗi đơn một lần "Đã nhận tiền" đang có hiệu lực.
CREATE UNIQUE INDEX payment_actions_bank_once ON payment_actions (bank_transaction_id) WHERE undone_at IS NULL;
CREATE UNIQUE INDEX payment_actions_intent_once ON payment_actions (payment_intent_id) WHERE undone_at IS NULL;
CREATE UNIQUE INDEX payment_actions_receive_once ON payment_actions (order_id) WHERE kind = 'RECEIVE' AND undone_at IS NULL;
CREATE INDEX bank_transactions_review_idx ON bank_transactions (merchant_id, id DESC) WHERE review IS NOT NULL;

ALTER TABLE sepay_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_actions ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON sepay_status
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY merchant_isolation ON payment_actions
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
GRANT SELECT, INSERT, UPDATE ON sepay_status TO saas_app;
GRANT SELECT, INSERT ON payment_actions TO saas_app;
GRANT UPDATE (undone_by, undone_at) ON payment_actions TO saas_app;

-- Thư báo khoản cần kiểm tra, theo lựa chọn "Báo khi đơn nhận đủ tiền". payment_id trỏ tới bank_transactions hoặc payment_intents.
ALTER TABLE alert_events ADD COLUMN payment_id uuid;
ALTER TABLE alert_events DROP CONSTRAINT alert_events_type_check;
ALTER TABLE alert_events ADD CONSTRAINT alert_events_type_check
  CHECK (type IN ('order_new', 'order_paid', 'booking_new', 'booking_reminder', 'feedback_new', 'payment_review'));
ALTER TABLE alert_events DROP CONSTRAINT alert_events_target_check;
ALTER TABLE alert_events ADD CONSTRAINT alert_events_target_check CHECK (num_nonnulls(order_id, booking_id, feedback_id, payment_id) = 1);
ALTER TABLE alert_events ADD CONSTRAINT alert_events_payment_target_check CHECK ((type = 'payment_review') = (payment_id IS NOT NULL));
CREATE UNIQUE INDEX alert_events_payment_once ON alert_events (merchant_id, payment_id) WHERE payment_id IS NOT NULL;

-- Như 041, thêm việc ghi nhận tay và tình trạng SePay vào quy trình hủy dữ liệu cửa hàng.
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
