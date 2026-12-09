-- 005: đơn hàng (trả tiền khi nhận). Dòng đơn chép lại tên và giá tại lúc đặt,
-- nên sửa hoặc xóa sản phẩm không làm đổi đơn cũ (product_id cố ý không có FK).

CREATE TABLE orders (
  id               uuid PRIMARY KEY,
  merchant_id      uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  code             text NOT NULL,
  client_ref       uuid NOT NULL,
  status           text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'shipping', 'done', 'cancelled')),
  customer_name    text NOT NULL CHECK (char_length(customer_name) BETWEEN 1 AND 80),
  customer_phone   text NOT NULL CHECK (customer_phone ~ '^0[0-9]{9}$'),
  customer_address text NOT NULL CHECK (char_length(customer_address) BETWEEN 5 AND 300),
  note             text CHECK (char_length(note) <= 500),
  total            bigint NOT NULL CHECK (total >= 0),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, client_ref),
  UNIQUE (merchant_id, code),
  UNIQUE (id, merchant_id)
);
CREATE INDEX orders_list_idx ON orders (merchant_id, id DESC);
CREATE INDEX orders_phone_idx ON orders (merchant_id, customer_phone, created_at);

CREATE TABLE order_items (
  order_id     uuid NOT NULL,
  merchant_id  uuid NOT NULL,
  position     smallint NOT NULL,
  product_id   uuid NOT NULL,
  name         text NOT NULL,
  unit         text,
  price        bigint NOT NULL CHECK (price >= 0),
  quantity     smallint NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  PRIMARY KEY (order_id, position),
  FOREIGN KEY (order_id, merchant_id) REFERENCES orders (id, merchant_id) ON DELETE CASCADE
);

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON orders
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY merchant_isolation ON order_items
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());

-- Ứng dụng không xóa được đơn, và sau khi tạo chỉ đổi được trạng thái.
GRANT SELECT, INSERT ON orders, order_items TO saas_app;
GRANT UPDATE (status, updated_at) ON orders TO saas_app;
