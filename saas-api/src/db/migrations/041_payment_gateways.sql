-- 041: trả tiền qua cổng thanh toán bằng tài khoản của chính shop (ADR-007). Cổng đầu tiên: ZaloPay.
-- Tiền đi thẳng từ khách tới shop; hệ thống chỉ tạo mã và ghi nhận kết quả.

ALTER TABLE orders DROP CONSTRAINT orders_payment_method_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_method_check CHECK (payment_method IN ('cod', 'bank', 'zalopay'));

-- Đổi khóa thì thêm dòng mới và cho dòng cũ nghỉ: khoản khách đang trả dở vẫn kiểm được bằng khóa cũ.
CREATE TABLE payment_gateways (
  id           uuid PRIMARY KEY,
  merchant_id  uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  provider     text NOT NULL CHECK (provider IN ('zalopay')),
  public_id    text NOT NULL CHECK (char_length(public_id) BETWEEN 1 AND 60),
  secrets_enc  text, -- mã hóa bằng SECRET_KEY; xóa hẳn sau khi nghỉ 2 ngày
  created_at   timestamptz NOT NULL DEFAULT now(),
  retired_at   timestamptz,
  rejected_at  timestamptz, -- lần gần nhất cổng từ chối khóa; tạo được mã thì xóa
  UNIQUE (id, merchant_id),
  CHECK (secrets_enc IS NOT NULL OR retired_at IS NOT NULL)
);
CREATE UNIQUE INDEX payment_gateways_active_idx ON payment_gateways (merchant_id, provider) WHERE retired_at IS NULL;

-- Mỗi mã trả tiền đã tạo là một dòng. Không xóa; chỉ sửa trạng thái và kết quả.
CREATE TABLE payment_intents (
  id               uuid PRIMARY KEY,
  merchant_id      uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  order_id         uuid NOT NULL,
  gateway_id       uuid NOT NULL,
  provider_ref     text NOT NULL,
  amount           bigint NOT NULL CHECK (amount > 0),
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired', 'failed')),
  qr_content       text,
  created_at       timestamptz NOT NULL,
  expires_at       timestamptz NOT NULL,
  next_check_at    timestamptz,
  provider_txn_id  text,
  paid_amount      bigint CHECK (paid_amount > 0),
  paid_at          timestamptz, -- giờ cổng báo
  settled_at       timestamptz, -- giờ hệ thống ghi nhận
  review           text CHECK (review IN ('OVERPAID', 'ORDER_CLOSED', 'AMOUNT_MISMATCH')),
  UNIQUE (merchant_id, provider_ref),
  FOREIGN KEY (order_id, merchant_id) REFERENCES orders (id, merchant_id) ON DELETE CASCADE,
  FOREIGN KEY (gateway_id, merchant_id) REFERENCES payment_gateways (id, merchant_id),
  CHECK ((status = 'paid') = (paid_amount IS NOT NULL AND paid_at IS NOT NULL AND settled_at IS NOT NULL))
);
CREATE INDEX payment_intents_order_idx ON payment_intents (order_id, id DESC);
CREATE INDEX payment_intents_due_idx ON payment_intents (next_check_at) WHERE next_check_at IS NOT NULL;
CREATE INDEX payment_intents_settled_idx ON payment_intents (merchant_id, settled_at DESC) WHERE status = 'paid';
CREATE UNIQUE INDEX payment_intents_txn_idx ON payment_intents (gateway_id, provider_txn_id) WHERE provider_txn_id IS NOT NULL;

ALTER TABLE payment_gateways ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_intents ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON payment_gateways
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY merchant_isolation ON payment_intents
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());

GRANT SELECT, INSERT ON payment_gateways, payment_intents TO saas_app;
GRANT UPDATE (retired_at, rejected_at) ON payment_gateways TO saas_app;
GRANT UPDATE (status, qr_content, next_check_at, provider_txn_id, paid_amount, paid_at, settled_at, review) ON payment_intents TO saas_app;

-- Tác vụ nền: chỉ trả mã cửa hàng có khoản tới giờ hỏi lại, không lộ dữ liệu khác.
CREATE FUNCTION due_payment_merchants(at timestamptz, max_rows integer) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT merchant_id FROM payment_intents WHERE next_check_at <= at
    GROUP BY merchant_id ORDER BY min(next_check_at) LIMIT max_rows
  $$;
REVOKE ALL ON FUNCTION due_payment_merchants(timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION due_payment_merchants(timestamptz, integer) TO saas_app;

-- Khóa của cổng đã nghỉ quá 2 ngày không còn khoản nào cần kiểm: xóa hẳn.
CREATE FUNCTION clear_retired_gateway_secrets(at timestamptz) RETURNS integer
  LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    WITH cleared AS (
      UPDATE payment_gateways SET secrets_enc = NULL
      WHERE secrets_enc IS NOT NULL AND retired_at < LEAST(at, now()) - interval '2 days' RETURNING 1
    ) SELECT count(*)::int FROM cleared
  $$;
REVOKE ALL ON FUNCTION clear_retired_gateway_secrets(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION clear_retired_gateway_secrets(timestamptz) TO saas_app;

-- Như 038, thêm cổng thanh toán vào quy trình hủy dữ liệu cửa hàng.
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
  DELETE FROM payment_accounts WHERE merchant_id = p_merchant;
  DELETE FROM apps WHERE merchant_id = p_merchant; -- kéo theo bản nháp và bản phát hành
  DELETE FROM entitlements WHERE merchant_id = p_merchant;
  DELETE FROM plan_reminders WHERE merchant_id = p_merchant;
  DELETE FROM merchant_invites WHERE merchant_id = p_merchant;
  DELETE FROM merchant_members WHERE merchant_id = p_merchant;

  UPDATE merchants SET purged_at = now() WHERE id = p_merchant;
END $$;
