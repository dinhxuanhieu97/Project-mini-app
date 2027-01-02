-- S605: chốt đơn ngay trong giao dịch đổi giá hoặc ngừng bán.
CREATE INDEX addon_orders_pending_addon_idx ON addon_orders (addon_key) WHERE status = 'pending';

CREATE FUNCTION addon_close_changed_orders() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE addon_orders
     SET status = CASE
       WHEN expires_at <= statement_timestamp() THEN 'expired'
       WHEN NOT NEW.active THEN 'addon_gone'
       ELSE 'price_changed'
     END,
     closed_at = clock_timestamp()
   WHERE addon_key = NEW.key AND status = 'pending';
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION addon_close_changed_orders() FROM PUBLIC;

-- Chờ lấy đủ khóa danh mục trước khi đóng đơn liên shop, kể cả khi Own sửa nhiều món một lượt.
CREATE CONSTRAINT TRIGGER addons_close_changed_orders
  AFTER UPDATE ON addons DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (OLD.price_credit IS DISTINCT FROM NEW.price_credit OR (OLD.active AND NOT NEW.active))
  EXECUTE FUNCTION addon_close_changed_orders();

-- Đóng cả những đơn đang sai giá hoặc thuộc món đã ngừng bán trước migration.
UPDATE addon_orders o
   SET status = addon_order_state(o), closed_at = now()
  FROM addons a
 WHERE o.addon_key = a.key AND o.status = 'pending'
   AND (NOT a.active OR a.price_credit <> o.price_credit);

-- Chỉ thay đơn còn chờ sau khi lấy được khóa trên dòng đơn.
CREATE OR REPLACE FUNCTION addon_order_open(p_key text, p_price bigint, p_now timestamptz, p_can_topup boolean)
  RETURNS TABLE (order_id uuid, granted_until timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE m uuid := current_merchant_id(); bal bigint; a addons%ROWTYPE; o addon_orders; st text; new_id uuid;
BEGIN
  IF m IS NULL THEN RAISE EXCEPTION 'no merchant' USING ERRCODE = '42501'; END IF;
  PERFORM wallet_open();
  SELECT w.balance INTO bal FROM wallets w WHERE w.merchant_id = m FOR UPDATE;
  SELECT * INTO a FROM addons x WHERE x.key = p_key AND x.active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'addon not found' USING ERRCODE = 'P0002'; END IF;
  IF a.price_credit <> p_price THEN RAISE EXCEPTION 'price changed' USING ERRCODE = 'CR005'; END IF;
  IF a.plan_key IS NOT NULL AND (SELECT plan_new_expiry(s.plan_key, s.plan_expires_at, a.plan_key, a.months, now()) FROM merchants s WHERE s.id = m) IS NULL THEN
    RAISE EXCEPTION 'plan too far ahead' USING ERRCODE = 'CR006';
  END IF;
  IF bal >= a.price_credit THEN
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
    UPDATE addon_orders x SET status = CASE WHEN st = 'pending' THEN 'replaced' ELSE st END, closed_at = now()
      WHERE x.id = o.id AND x.status = 'pending';
  END IF;
  INSERT INTO addon_orders (merchant_id, addon_key, price_credit, due_credit, expires_at)
    VALUES (m, p_key, a.price_credit, a.price_credit - bal, now() + interval '24 hours') RETURNING addon_orders.id INTO new_id;
  RETURN QUERY SELECT new_id, NULL::timestamptz;
END $$;

CREATE OR REPLACE FUNCTION addon_order_settle(p_merchant uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o addon_orders; st text; until_at timestamptz;
BEGIN
  SELECT * INTO o FROM addon_orders WHERE merchant_id = p_merchant AND status = 'pending';
  IF NOT FOUND THEN RETURN; END IF;
  BEGIN
    -- Giữ giá đứng yên từ lúc so tới lúc trừ.
    PERFORM 1 FROM addons WHERE key = o.addon_key FOR SHARE;
    -- Own có thể đã đóng đơn trong lúc webhook chờ khóa giá.
    SELECT * INTO o FROM addon_orders WHERE id = o.id AND status = 'pending';
    IF NOT FOUND THEN RETURN; END IF;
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

-- Xác nhận bằng ví gắn với đúng đơn. Nếu tiền đã về trước, đọc lại đơn đã xong.
CREATE FUNCTION addon_order_pay_from_wallet(p_id uuid, p_key text, p_price bigint, p_now timestamptz) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE m uuid := current_merchant_id(); bal bigint; o addon_orders;
BEGIN
  IF m IS NULL THEN RAISE EXCEPTION 'no merchant' USING ERRCODE = '42501'; END IF;
  SELECT balance INTO bal FROM wallets WHERE merchant_id = m FOR UPDATE;
  PERFORM 1 FROM addons WHERE key = p_key FOR SHARE;
  SELECT * INTO o FROM addon_orders WHERE id = p_id AND merchant_id = m AND addon_key = p_key;
  IF NOT FOUND THEN RAISE EXCEPTION 'order not found' USING ERRCODE = 'P0002'; END IF;
  IF addon_order_state(o) <> 'pending' THEN RETURN; END IF;
  IF o.price_credit IS DISTINCT FROM p_price THEN RAISE EXCEPTION 'price changed' USING ERRCODE = 'CR005'; END IF;
  IF bal < o.price_credit THEN RETURN; END IF;
  PERFORM claim_addon(p_key, p_now);
END $$;
REVOKE ALL ON FUNCTION addon_order_pay_from_wallet(uuid, text, bigint, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION addon_order_pay_from_wallet(uuid, text, bigint, timestamptz) TO saas_app;
