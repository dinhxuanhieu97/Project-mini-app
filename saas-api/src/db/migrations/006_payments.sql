-- 006: chuyển khoản VietQR tự đối soát qua SePay. Luồng chép chọn lọc từ PNTicket (004_payments).
-- Tiền đi thẳng vào tài khoản ngân hàng của shop; hệ thống chỉ ghi nhận giao dịch SePay báo về.

CREATE TABLE payment_accounts (
  merchant_id       uuid PRIMARY KEY REFERENCES merchants (id) ON DELETE CASCADE,
  bank_code         text NOT NULL CHECK (bank_code ~ '^[A-Za-z0-9]{2,20}$'),
  account_number    text NOT NULL CHECK (account_number ~ '^[0-9A-Za-z]{4,30}$'),
  account_name      text NOT NULL CHECK (char_length(account_name) BETWEEN 1 AND 120),
  webhook_key_hash  text NOT NULL, -- chỉ lưu dạng băm, không lưu khóa gốc
  updated_at        timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE orders
  ADD COLUMN payment_method text NOT NULL DEFAULT 'cod' CHECK (payment_method IN ('cod', 'bank')),
  ADD COLUMN paid_amount    bigint NOT NULL DEFAULT 0,
  ADD COLUMN paid_at        timestamptz,
  ADD CONSTRAINT orders_paid_range CHECK (paid_amount BETWEEN 0 AND total);

-- Mỗi giao dịch tiền vào ghi đúng một lần; không sửa số tiền, không xóa.
CREATE TABLE bank_transactions (
  id               uuid PRIMARY KEY,
  merchant_id      uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  provider_txn_id  text NOT NULL,
  account_number   text NOT NULL,
  amount           bigint NOT NULL CHECK (amount > 0),
  content          text NOT NULL,
  reference_code   text,
  transaction_at   timestamptz NOT NULL,
  received_at      timestamptz NOT NULL DEFAULT now(),
  order_id         uuid,
  review           text CHECK (review IN ('UNMATCHED', 'AMBIGUOUS', 'OVERPAID', 'ORDER_CLOSED', 'OTHER_ACCOUNT')),
  UNIQUE (merchant_id, account_number, provider_txn_id),
  FOREIGN KEY (order_id, merchant_id) REFERENCES orders (id, merchant_id) ON DELETE CASCADE
);
CREATE INDEX bank_transactions_list_idx ON bank_transactions (merchant_id, id DESC);

ALTER TABLE payment_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON payment_accounts
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY merchant_isolation ON bank_transactions
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());

GRANT SELECT, INSERT, UPDATE ON payment_accounts TO saas_app;
GRANT SELECT, INSERT ON bank_transactions TO saas_app;
GRANT UPDATE (order_id, review) ON bank_transactions TO saas_app;
GRANT UPDATE (paid_amount, paid_at) ON orders TO saas_app;
