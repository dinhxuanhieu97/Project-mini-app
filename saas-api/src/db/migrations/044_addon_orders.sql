-- 044: trả tiền ngay trong Kho tiện ích (S431, ADR-008, đợt 1: chuyển khoản).
-- Tiền vẫn đi qua ví: nạp vào ví và lập hóa đơn như cũ, rồi tự mua món đang chờ trong cùng transaction.
-- Mọi đường đều khóa dòng wallets trước tiên, nên webhook, mở đơn, hủy đơn và mua ngay của một shop luôn xếp hàng.

-- Đơn mua chờ tiền. Ứng dụng chỉ đọc; ghi qua hàm. Xóa hẳn cửa hàng thì giữ lại cùng ví và sổ cái.
CREATE TABLE addon_orders (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id    uuid NOT NULL REFERENCES wallets (merchant_id) ON DELETE CASCADE,
  addon_key      text NOT NULL REFERENCES addons (key),
  -- Giá người mua đã thấy; giá đổi thì không tự mua.
  price_credit   bigint NOT NULL CHECK (price_credit > 0),
  -- Còn thiếu lúc bấm mua. Số phải trả bây giờ luôn tính lại từ số dư.
  due_credit     bigint NOT NULL CHECK (due_credit > 0),
  method         text NOT NULL DEFAULT 'bank' CHECK (method IN ('bank')),
  status         text NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'done', 'cancelled', 'replaced', 'expired', 'price_changed', 'addon_gone', 'failed')),
  granted_until  timestamptz,
  -- Giờ lúc ghi, không phải lúc mở transaction: đơn phải chờ khóa ví vẫn đứng sau đơn đã xong trước nó.
  created_at     timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at     timestamptz NOT NULL,
  closed_at      timestamptz,
  CHECK ((status = 'pending') = (closed_at IS NULL)),
  CHECK ((status = 'done') = (granted_until IS NOT NULL))
);
CREATE UNIQUE INDEX addon_orders_one_pending ON addon_orders (merchant_id) WHERE status = 'pending';
CREATE INDEX addon_orders_merchant_idx ON addon_orders (merchant_id, created_at DESC);
ALTER TABLE addon_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON addon_orders USING (merchant_id = current_merchant_id());
GRANT SELECT ON addon_orders TO saas_app;

-- Đơn đang chờ còn mua được không. Dùng chung lúc tiền về và lúc hiện cho người mua, để hai nơi không nói khác nhau.
CREATE FUNCTION addon_order_state(o addon_orders) RETURNS text LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT CASE
    WHEN o.status <> 'pending' THEN o.status
    WHEN o.expires_at <= now() THEN 'expired'
    WHEN NOT EXISTS (SELECT 1 FROM addons a WHERE a.key = o.addon_key AND a.active) THEN 'addon_gone'
    WHEN NOT EXISTS (SELECT 1 FROM addons a WHERE a.key = o.addon_key AND a.price_credit = o.price_credit) THEN 'price_changed'
    ELSE 'pending'
  END
$$;

-- Trừ Credit và cấp quyền lợi. Dùng nội bộ; người gọi đã chắc tiện ích còn bán.
CREATE FUNCTION addon_grant(p_merchant uuid, p_key text, p_now timestamptz) RETURNS TABLE (id uuid, expires_at timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  a addons%ROWTYPE;
  new_id uuid := gen_random_uuid();
  exp timestamptz;
BEGIN
  SELECT * INTO a FROM addons WHERE key = p_key AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'addon not found' USING ERRCODE = 'P0002'; END IF;
  IF a.price_credit > 0 THEN
    PERFORM wallet_post(p_merchant, -a.price_credit, 'addon', 'addon:' || a.key || ':' || new_id, 'Mua ' || a.name);
  END IF;
  exp := p_now + make_interval(months => a.months);
  INSERT INTO entitlements (id, merchant_id, key, quota, expires_at, source)
    VALUES (new_id, p_merchant, a.entitlement_key, a.quota, exp, 'addon:' || a.key);
  RETURN QUERY SELECT new_id, exp;
END $$;
REVOKE ALL ON FUNCTION addon_grant(uuid, text, timestamptz) FROM PUBLIC;

-- Mua ngay bằng Credit có sẵn. Đang có đơn chờ cho chính món này thì đóng luôn, để tiền về sau không mua lần nữa.
CREATE OR REPLACE FUNCTION claim_addon(p_key text, p_now timestamptz) RETURNS TABLE (id uuid, expires_at timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE m uuid := current_merchant_id(); g record;
BEGIN
  IF m IS NULL THEN RAISE EXCEPTION 'no merchant' USING ERRCODE = '42501'; END IF;
  PERFORM wallet_open();
  PERFORM 1 FROM wallets w WHERE w.merchant_id = m FOR UPDATE;
  SELECT * INTO g FROM addon_grant(m, p_key, p_now);
  UPDATE addon_orders o SET status = 'done', granted_until = g.expires_at, closed_at = now()
    WHERE o.merchant_id = m AND o.addon_key = p_key AND o.status = 'pending';
  RETURN QUERY SELECT g.id, g.expires_at;
END $$;

-- Bấm Mua: đủ Credit thì mua luôn (order_id NULL), thiếu thì mở đơn chờ tiền 24 giờ.
-- p_can_topup = false (chưa mở nạp, hoặc người bấm chưa xác minh email) thì thiếu Credit là báo CR001.
CREATE FUNCTION addon_order_open(p_key text, p_price bigint, p_now timestamptz, p_can_topup boolean)
  RETURNS TABLE (order_id uuid, granted_until timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE m uuid := current_merchant_id(); bal bigint; price bigint; o addon_orders; st text; new_id uuid;
BEGIN
  IF m IS NULL THEN RAISE EXCEPTION 'no merchant' USING ERRCODE = '42501'; END IF;
  PERFORM wallet_open();
  SELECT w.balance INTO bal FROM wallets w WHERE w.merchant_id = m FOR UPDATE;
  SELECT a.price_credit INTO price FROM addons a WHERE a.key = p_key AND a.active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'addon not found' USING ERRCODE = 'P0002'; END IF;
  IF price <> p_price THEN RAISE EXCEPTION 'price changed' USING ERRCODE = 'CR005'; END IF;
  IF bal >= price THEN
    RETURN QUERY SELECT NULL::uuid, c.expires_at FROM claim_addon(p_key, p_now) c;
    RETURN;
  END IF;
  IF NOT p_can_topup THEN RAISE EXCEPTION 'insufficient credit' USING ERRCODE = 'CR001', DETAIL = bal::text; END IF;

  SELECT * INTO o FROM addon_orders x WHERE x.merchant_id = m AND x.status = 'pending';
  IF FOUND THEN
    st := addon_order_state(o);
    -- Hai người, hoặc bấm hai lần, cùng một món: dùng chung một đơn.
    IF st = 'pending' AND o.addon_key = p_key THEN
      UPDATE addon_orders x SET expires_at = now() + interval '24 hours' WHERE x.id = o.id;
      RETURN QUERY SELECT o.id, NULL::timestamptz;
      RETURN;
    END IF;
    UPDATE addon_orders x SET status = CASE WHEN st = 'pending' THEN 'replaced' ELSE st END, closed_at = now() WHERE x.id = o.id;
  END IF;
  INSERT INTO addon_orders (merchant_id, addon_key, price_credit, due_credit, expires_at)
    VALUES (m, p_key, price, price - bal, now() + interval '24 hours') RETURNING addon_orders.id INTO new_id;
  RETURN QUERY SELECT new_id, NULL::timestamptz;
END $$;
REVOKE ALL ON FUNCTION addon_order_open(text, bigint, timestamptz, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION addon_order_open(text, bigint, timestamptz, boolean) TO saas_app;

-- Hủy đúng đơn người dùng đang thấy. Đơn đã xong hoặc đã đóng thì không đổi gì.
CREATE FUNCTION addon_order_cancel(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE m uuid := current_merchant_id();
BEGIN
  IF m IS NULL THEN RAISE EXCEPTION 'no merchant' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM wallets WHERE merchant_id = m FOR UPDATE;
  UPDATE addon_orders SET status = 'cancelled', closed_at = now() WHERE id = p_id AND merchant_id = m AND status = 'pending';
END $$;
REVOKE ALL ON FUNCTION addon_order_cancel(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION addon_order_cancel(uuid) TO saas_app;

-- Tiền vừa vào ví: mua món đang chờ nếu còn đúng điều kiện. Dùng nội bộ; người gọi đang giữ khóa ví.
-- Lỗi ở bước mua chỉ hoàn tác bước mua: tiền nạp và hóa đơn vẫn còn, đơn ghi là failed.
CREATE FUNCTION addon_order_settle(p_merchant uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o addon_orders; st text; until_at timestamptz;
BEGIN
  SELECT * INTO o FROM addon_orders WHERE merchant_id = p_merchant AND status = 'pending';
  IF NOT FOUND THEN RETURN; END IF;
  BEGIN
    -- Giữ giá đứng yên từ lúc so tới lúc trừ.
    PERFORM 1 FROM addons WHERE key = o.addon_key FOR SHARE;
    st := addon_order_state(o);
    -- Cửa hàng đã xóa thì không mua thêm; tiền vẫn ghi vào ví như trước nay.
    IF EXISTS (SELECT 1 FROM merchants WHERE id = p_merchant AND status = 'deleted') THEN st := 'cancelled'; END IF;
    IF st <> 'pending' THEN
      UPDATE addon_orders SET status = st, closed_at = now() WHERE id = o.id;
      RETURN;
    END IF;
    IF (SELECT balance FROM wallets WHERE merchant_id = p_merchant) < o.price_credit THEN RETURN; END IF;
    SELECT g.expires_at INTO until_at FROM addon_grant(p_merchant, o.addon_key, now()) g;
    UPDATE addon_orders SET status = 'done', granted_until = until_at, closed_at = now() WHERE id = o.id;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'addon order % failed: % %', o.id, SQLSTATE, SQLERRM;
    UPDATE addon_orders SET status = 'failed', closed_at = now() WHERE id = o.id;
  END;
END $$;
REVOKE ALL ON FUNCTION addon_order_settle(uuid) FROM PUBLIC;

-- Như 021, thêm bước mua món đang chờ. Webhook và việc quản trị gán khoản nạp đều đi qua đây.
CREATE OR REPLACE FUNCTION wallet_credit_tx(p_tx uuid, p_merchant uuid, p_vat numeric, p_ref text, p_note text) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE t platform_bank_transactions; cr bigint; pretax bigint;
BEGIN
  SELECT * INTO t FROM platform_bank_transactions WHERE id = p_tx;
  cr := t.amount / credit_vnd();
  IF cr <= 0 THEN RAISE EXCEPTION 'amount too small' USING ERRCODE = 'CR004'; END IF;
  PERFORM wallet_post(p_merchant, cr, 'topup', p_ref,
                      'Nạp ' || replace(to_char(t.amount, 'FM999,999,999,999'), ',', '.') || 'đ ' || p_note
                        || CASE WHEN t.amount % credit_vnd() > 0 THEN ' (lẻ ' || t.amount % credit_vnd() || 'đ không quy đổi)' ELSE '' END);
  pretax := CASE WHEN p_vat IS NULL THEN t.amount ELSE round(t.amount * 100 / (100 + p_vat)) END;
  INSERT INTO invoices (merchant_id, bank_tx_id, credits, total_vnd, vat_rate, pretax_vnd, vat_vnd, paid_at)
    VALUES (p_merchant, t.id, cr, t.amount, p_vat, pretax, t.amount - pretax, t.transaction_at);
  PERFORM addon_order_settle(p_merchant);
  RETURN (SELECT balance FROM wallets WHERE merchant_id = p_merchant);
END $$;
