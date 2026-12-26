-- 049: đơn trả khi nhận đặt trong Zalo phải được khách xác nhận qua Checkout SDK (ADR-009, S434).
-- Không bảng nào ở đây ghi nhận tiền: Zalo chỉ báo khách đã xác nhận, không báo số tiền.

-- Mini App trên Zalo và khóa Checkout của nó. Khóa là của nền tảng, chỉ quyền quản trị DB ghi được.
CREATE TABLE zalo_apps (
  mini_app_id      text PRIMARY KEY CHECK (mini_app_id ~ '^[0-9]{5,25}$'),
  zalo_app_id      text NOT NULL UNIQUE CHECK (zalo_app_id ~ '^[0-9]{5,25}$'),
  merchant_id      uuid UNIQUE REFERENCES merchants (id) ON DELETE CASCADE, -- NULL = app chung của nền tảng
  checkout_key_enc text, -- mã hóa bằng SECRET_KEY
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX zalo_apps_shared_idx ON zalo_apps ((true)) WHERE merchant_id IS NULL;

-- Đơn cần khách xác nhận trong Zalo. Khách mở lại màn xác nhận thì zalo_order_id đổi theo lần mở mới.
CREATE TABLE zalo_checkouts (
  order_id       uuid PRIMARY KEY,
  merchant_id    uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  mini_app_id    text NOT NULL,
  zalo_order_id  text CHECK (char_length(zalo_order_id) <= 100),
  confirmed_at   timestamptz,
  reported_code  smallint CHECK (reported_code IN (1, -1)), -- kết quả đã báo lại Zalo
  report_tries   int NOT NULL DEFAULT 0,
  next_report_at timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mini_app_id, zalo_order_id),
  FOREIGN KEY (order_id, merchant_id) REFERENCES orders (id, merchant_id) ON DELETE CASCADE,
  CHECK (confirmed_at IS NULL OR zalo_order_id IS NOT NULL)
);
CREATE INDEX zalo_checkouts_merchant_idx ON zalo_checkouts (merchant_id);
CREATE INDEX zalo_checkouts_report_idx ON zalo_checkouts (next_report_at) WHERE confirmed_at IS NOT NULL AND reported_code IS NULL;

-- Lời báo của Zalo đã kiểm chữ ký nhưng chưa biết của đơn nào. Khớp được đơn thì xóa.
CREATE TABLE zalo_notices (
  mini_app_id   text NOT NULL,
  zalo_order_id text NOT NULL CHECK (char_length(zalo_order_id) <= 100),
  received_at   timestamptz NOT NULL,
  next_try_at   timestamptz NOT NULL,
  PRIMARY KEY (mini_app_id, zalo_order_id)
);
CREATE INDEX zalo_notices_due_idx ON zalo_notices (next_try_at);

ALTER TABLE zalo_apps ENABLE ROW LEVEL SECURITY;
ALTER TABLE zalo_checkouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE zalo_notices ENABLE ROW LEVEL SECURITY; -- không policy: chỉ đọc ghi qua hàm bên dưới
CREATE POLICY shared_or_own ON zalo_apps FOR SELECT USING (merchant_id IS NULL OR merchant_id = current_merchant_id());
CREATE POLICY merchant_isolation ON zalo_checkouts
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());

GRANT SELECT ON zalo_apps TO saas_app;
GRANT SELECT, INSERT ON zalo_checkouts TO saas_app;
-- Không cấp confirmed_at: chỉ match_zalo_notice đặt được, tức phải có lời báo của Zalo.
GRANT UPDATE (zalo_order_id, reported_code, report_tries, next_report_at) ON zalo_checkouts TO saas_app;

-- Khớp lời báo đang giữ với đơn đã biết mã Zalo. Trả false khi chưa khớp được.
CREATE FUNCTION match_zalo_notice(p_app text, p_order text) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE zalo_checkouts z SET confirmed_at = COALESCE(z.confirmed_at, n.received_at)
  FROM zalo_notices n
  WHERE n.mini_app_id = p_app AND n.zalo_order_id = p_order AND z.mini_app_id = p_app AND z.zalo_order_id = p_order;
  IF NOT FOUND THEN RETURN false; END IF;
  DELETE FROM zalo_notices WHERE mini_app_id = p_app AND zalo_order_id = p_order;
  RETURN true;
END $$;

CREATE FUNCTION record_zalo_notice(p_app text, p_order text, at timestamptz) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO zalo_notices (mini_app_id, zalo_order_id, received_at, next_try_at) VALUES (p_app, p_order, at, at) ON CONFLICT DO NOTHING;
  RETURN match_zalo_notice(p_app, p_order);
END $$;

-- Tác vụ nền nhận các lời báo chưa khớp, dời giờ thử kế tiếp thưa dần. Quá 3 ngày thì bỏ.
CREATE FUNCTION claim_zalo_notices(p_app text, at timestamptz, max_rows integer) RETURNS SETOF text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM zalo_notices WHERE received_at < LEAST(at, now()) - interval '3 days';
  RETURN QUERY
    UPDATE zalo_notices n SET next_try_at = at + GREATEST(interval '30 seconds', at - n.received_at)
    WHERE (n.mini_app_id, n.zalo_order_id) IN (
      SELECT d.mini_app_id, d.zalo_order_id FROM zalo_notices d
      WHERE d.mini_app_id = p_app AND d.next_try_at <= at ORDER BY d.next_try_at LIMIT max_rows FOR UPDATE SKIP LOCKED)
    RETURNING n.zalo_order_id;
END $$;

-- Kết quả cần báo Zalo: 1 đã thu tiền, -1 đã hủy, NULL chưa có gì để báo. Đơn hủy mà đã có tiền thì shop phải hoàn, chưa báo.
CREATE FUNCTION zalo_order_result(p_status text, p_total bigint, p_paid bigint) RETURNS integer
  LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN p_status = 'cancelled' THEN CASE WHEN p_paid = 0 THEN -1 END
                WHEN p_status = 'done' OR p_paid >= p_total THEN 1 END
  $$;

CREATE FUNCTION due_zalo_report_merchants(at timestamptz, max_tries integer, max_rows integer) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT z.merchant_id FROM zalo_checkouts z JOIN orders o ON o.id = z.order_id
    WHERE z.confirmed_at IS NOT NULL AND z.reported_code IS NULL AND z.report_tries < max_tries AND z.next_report_at <= at
      AND zalo_order_result(o.status, o.total, o.paid_amount) IS NOT NULL
    GROUP BY z.merchant_id ORDER BY min(z.next_report_at) LIMIT max_rows
  $$;

REVOKE ALL ON FUNCTION match_zalo_notice(text, text), record_zalo_notice(text, text, timestamptz),
  claim_zalo_notices(text, timestamptz, integer), due_zalo_report_merchants(timestamptz, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION match_zalo_notice(text, text), record_zalo_notice(text, text, timestamptz),
  claim_zalo_notices(text, timestamptz, integer), due_zalo_report_merchants(timestamptz, integer, integer) TO saas_app;

-- Như 045, thêm phần xác nhận qua Zalo vào quy trình hủy dữ liệu cửa hàng.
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
  DELETE FROM zalo_checkouts WHERE merchant_id = p_merchant; -- trước đơn vì trỏ tới đơn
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
  DELETE FROM zalo_apps WHERE merchant_id = p_merchant;
  DELETE FROM apps WHERE merchant_id = p_merchant; -- kéo theo bản nháp và bản phát hành
  DELETE FROM entitlements WHERE merchant_id = p_merchant;
  DELETE FROM plan_reminders WHERE merchant_id = p_merchant;
  DELETE FROM merchant_invites WHERE merchant_id = p_merchant;
  DELETE FROM merchant_members WHERE merchant_id = p_merchant;

  UPDATE merchants SET purged_at = now() WHERE id = p_merchant;
END $$;
