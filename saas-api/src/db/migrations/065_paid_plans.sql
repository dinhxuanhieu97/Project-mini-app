-- 065: gói trả phí "Bán hàng" cho từng cửa hàng (S512). Gói là một món trong `addons`, nên dùng lại ví, đơn chờ tiền, webhook, hóa đơn (ADR-008).
-- Chạy migration này CHƯA mở bán và chưa đổi hạn mức của ai: hai món gói ở trạng thái ngừng bán. Mở bán: hàm plans_open_sale() ở cuối file.

INSERT INTO plans (key, name, limits) VALUES (
  'ban-hang', 'Bán hàng',
  '{"storage_bytes": 5368709120,
    "items.banner": 200, "items.service": 200, "items.promotion": 200, "items.post": 200,
    "items.category": 200, "items.product": 2000, "items.branch": 3}'
);

-- Mỗi món đúng một loại: cộng hạn mức, hoặc đổi gói.
ALTER TABLE addons
  ALTER COLUMN entitlement_key DROP NOT NULL,
  ALTER COLUMN quota DROP NOT NULL,
  ADD COLUMN plan_key text REFERENCES plans (key),
  ADD CONSTRAINT addons_one_kind CHECK (
    (plan_key IS NULL AND entitlement_key IS NOT NULL AND quota IS NOT NULL)
    OR (plan_key IS NOT NULL AND entitlement_key IS NULL AND quota IS NULL));

INSERT INTO addons (key, name, plan_key, months, price_credit, sort_order, active) VALUES
  ('plan-ban-hang-12', 'Gói Bán hàng 12 tháng', 'ban-hang', 12, 3600, 1, false),
  ('plan-ban-hang-24', 'Gói Bán hàng 24 tháng', 'ban-hang', 24, 6480, 2, false);

-- Cửa hàng đang có gói trả phí còn hạn.
CREATE FUNCTION paid_plan_active(p_plan text, p_expires timestamptz) RETURNS boolean
  LANGUAGE sql STABLE AS $$ SELECT p_plan <> 'free' AND (p_expires IS NULL OR p_expires > now()) $$;

-- Hạn mới nếu mua `p_months` tháng của gói `p_buy` lúc `p_at`. Còn hạn đúng gói đó thì nối vào hạn cũ, không thì tính từ lúc mua.
-- Cộng tháng theo lịch Việt Nam. Trả NULL khi không mua được: vượt 36 tháng tính từ hôm nay, hoặc gói đang không hết hạn.
CREATE FUNCTION plan_new_expiry(p_plan text, p_expires timestamptz, p_buy text, p_months int, p_at timestamptz) RETURNS timestamptz
  LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN (p_plan = p_buy AND p_expires IS NULL) OR n.new_at > n.max_at THEN NULL ELSE n.new_at END
  FROM (SELECT
    (((CASE WHEN p_plan = p_buy AND p_expires > p_at THEN p_expires ELSE p_at END) AT TIME ZONE 'Asia/Ho_Chi_Minh') + make_interval(months => p_months)) AT TIME ZONE 'Asia/Ho_Chi_Minh' AS new_at,
    ((p_at AT TIME ZONE 'Asia/Ho_Chi_Minh') + interval '36 months') AT TIME ZONE 'Asia/Ho_Chi_Minh' AS max_at) n
$$;

-- Như 044, thêm món là gói. Mọi đường mua (mua ngay, tiền về, quản trị gán tay) đều qua đây.
-- Gói tính theo giờ của DB, không theo p_now do ứng dụng gửi: chèn SQL vào ứng dụng cũng không kéo dài hạn được.
CREATE OR REPLACE FUNCTION addon_grant(p_merchant uuid, p_key text, p_now timestamptz) RETURNS TABLE (id uuid, expires_at timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  a addons%ROWTYPE;
  s merchants%ROWTYPE;
  new_id uuid := gen_random_uuid();
  exp timestamptz;
BEGIN
  SELECT * INTO a FROM addons WHERE key = p_key AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'addon not found' USING ERRCODE = 'P0002'; END IF;
  IF a.plan_key IS NOT NULL THEN
    SELECT * INTO s FROM merchants m WHERE m.id = p_merchant FOR NO KEY UPDATE;
    exp := plan_new_expiry(s.plan_key, s.plan_expires_at, a.plan_key, a.months, now());
    IF exp IS NULL THEN RAISE EXCEPTION 'plan too far ahead' USING ERRCODE = 'CR006'; END IF;
  END IF;
  IF a.price_credit > 0 THEN
    PERFORM wallet_post(p_merchant, -a.price_credit, 'addon', 'addon:' || a.key || ':' || new_id, 'Mua ' || a.name);
  END IF;
  IF a.plan_key IS NOT NULL THEN
    UPDATE merchants m SET plan_key = a.plan_key, plan_expires_at = exp WHERE m.id = p_merchant;
  ELSE
    exp := p_now + make_interval(months => a.months);
    INSERT INTO entitlements (id, merchant_id, key, quota, expires_at, source)
      VALUES (new_id, p_merchant, a.entitlement_key, a.quota, exp, 'addon:' || a.key);
  END IF;
  RETURN QUERY SELECT new_id, exp;
END $$;

-- Như 044. Mua gói xong thì đơn chờ của thời hạn khác cũng đóng: tiền về sau nằm trong ví, không tự mua thêm một lần gói nữa.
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
  UPDATE addon_orders o SET status = 'replaced', closed_at = now()
    WHERE o.merchant_id = m AND o.status = 'pending'
      AND EXISTS (SELECT 1 FROM addons a WHERE a.key = p_key AND a.plan_key IS NOT NULL)
      AND EXISTS (SELECT 1 FROM addons a WHERE a.key = o.addon_key AND a.plan_key IS NOT NULL);
  RETURN QUERY SELECT g.id, g.expires_at;
END $$;

-- Như 044, thêm: gói không mua được (vượt 36 tháng) thì báo ngay, không mở đơn để người mua chuyển tiền rồi mới biết.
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
    UPDATE addon_orders x SET status = CASE WHEN st = 'pending' THEN 'replaced' ELSE st END, closed_at = now() WHERE x.id = o.id;
  END IF;
  INSERT INTO addon_orders (merchant_id, addon_key, price_credit, due_credit, expires_at)
    VALUES (m, p_key, a.price_credit, a.price_credit - bal, now() + interval '24 hours') RETURNING addon_orders.id INTO new_id;
  RETURN QUERY SELECT new_id, NULL::timestamptz;
END $$;

-- Chủ cửa hàng đưa gói đã hết hạn về Miễn phí. Không xóa gì; phần vượt mức vẫn hiện, chỉ không thêm mới được.
CREATE FUNCTION shop_plan_to_free() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE m uuid := current_merchant_id(); s merchants%ROWTYPE;
BEGIN
  IF m IS NULL OR NOT EXISTS (SELECT 1 FROM merchant_members WHERE merchant_id = m AND user_id = current_user_id() AND role = 'OWNER') THEN
    RAISE EXCEPTION 'owner only' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM merchants WHERE id = m FOR NO KEY UPDATE;
  IF s.plan_key = 'free' THEN RETURN; END IF;
  IF paid_plan_active(s.plan_key, s.plan_expires_at) THEN RAISE EXCEPTION 'plan still active' USING ERRCODE = 'CR007'; END IF;
  UPDATE merchants SET plan_key = 'free', plan_expires_at = NULL WHERE id = m;
END $$;
REVOKE ALL ON FUNCTION shop_plan_to_free() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION shop_plan_to_free() TO saas_app;

-- Như 033, thêm: cửa hàng có gói trả phí còn hạn không chiếm suất xuất bản miễn phí và không bị ai chiếm suất.
CREATE OR REPLACE FUNCTION other_published_shops() RETURNS TABLE (shop_id uuid, shop_name text, mine boolean)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('publish:' || o.user_id::text))
    FROM (SELECT user_id FROM merchant_members WHERE merchant_id = current_merchant_id() AND role = 'OWNER' ORDER BY user_id) o;
  IF (SELECT paid_plan_active(s.plan_key, s.plan_expires_at) FROM merchants s WHERE s.id = current_merchant_id()) THEN RETURN; END IF;
  RETURN QUERY
    SELECT m.id, m.name, bool_or(here.user_id = current_user_id())
    FROM merchant_members here
    JOIN users u ON u.id = here.user_id
    JOIN plans p ON p.key = u.plan_key AND p.limits->>'published_shops' = '1'
    JOIN merchant_members other ON other.user_id = here.user_id AND other.role = 'OWNER' AND other.merchant_id <> here.merchant_id
    JOIN merchants m ON m.id = other.merchant_id AND m.status = 'active' AND NOT paid_plan_active(m.plan_key, m.plan_expires_at)
    JOIN apps a ON a.merchant_id = m.id AND a.published_release_id IS NOT NULL
    WHERE here.merchant_id = current_merchant_id() AND here.role = 'OWNER'
    GROUP BY m.id, m.name;
END $$;

-- Bắt đầu bán: hạ mức gói Miễn phí, cấp bù đúng phần chênh (không hết hạn) cho mọi cửa hàng đang có, rồi mở bán hai món gói.
-- Chỉ chủ DB gọi được (lệnh `pnpm --filter api plans-open`). Chạy lại không cấp bù lần hai vì khi đó không còn phần chênh.
CREATE FUNCTION plans_open_sale() RETURNS integer
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  target jsonb := '{"items.product": 100, "items.branch": 1}';
  old jsonb;
  k text;
  n integer := 0;
BEGIN
  -- Cửa hàng tạo đúng lúc này phải chờ, để không rơi vào giữa hai mức.
  LOCK TABLE merchants IN SHARE ROW EXCLUSIVE MODE;
  SELECT limits INTO old FROM plans WHERE key = 'free' FOR UPDATE;
  FOR k IN SELECT jsonb_object_keys(target) LOOP
    IF (old->>k)::bigint > (target->>k)::bigint THEN
      INSERT INTO entitlements (id, merchant_id, key, quota, source)
        SELECT gen_random_uuid(), id, k, (old->>k)::bigint - (target->>k)::bigint, 'legacy' FROM merchants WHERE purged_at IS NULL;
      GET DIAGNOSTICS n = ROW_COUNT;
      UPDATE plans SET limits = jsonb_set(limits, ARRAY[k], target->k) WHERE key = 'free';
    END IF;
  END LOOP;
  UPDATE addons SET active = true WHERE plan_key IS NOT NULL;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION plans_open_sale() FROM PUBLIC;

-- Như 062, thêm một bước bỏ qua phần cấp bù.
CREATE OR REPLACE FUNCTION platform_delete_member(p_user uuid, p_email text, p_reason text) RETURNS uuid[]
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u users; shops uuid[]; fk record; in_use boolean; problem text;
BEGIN
  IF NOT platform_can('customers.delete') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  -- Nhận lời mời, thêm vào đội và đổi email đều khóa dòng này trước khi ghi.
  SELECT * INTO STRICT u FROM users WHERE id=p_user FOR UPDATE;
  IF u.email IS DISTINCT FROM lower(btrim(p_email)) THEN RAISE EXCEPTION 'email mismatch' USING ERRCODE='PA006'; END IF;
  IF p_user=current_user_id() OR EXISTS (SELECT FROM platform_admins WHERE user_id=p_user) THEN
    RAISE EXCEPTION 'Tài khoản thuộc đội nền tảng. Hãy gỡ khỏi đội trước khi dùng Khóa tài khoản.' USING ERRCODE='PA007';
  END IF;

  PERFORM 1 FROM merchant_members WHERE user_id=p_user ORDER BY merchant_id FOR UPDATE;
  shops := ARRAY(SELECT merchant_id FROM merchant_members WHERE user_id=p_user AND role='OWNER');
  IF EXISTS (SELECT FROM merchant_members WHERE user_id=p_user AND role<>'OWNER') THEN
    RAISE EXCEPTION 'Member đang tham gia cửa hàng khác. Hãy dùng Khóa tài khoản.' USING ERRCODE='PA007';
  END IF;
  -- Xuất bản giữ bản nháp trước khi khóa cửa hàng. Hai FK gián tiếp qua apps và wallets
  -- cần khóa cả dòng cha để chặn bản phát hành, sổ Credit và đơn tiện ích mới.
  PERFORM 1 FROM app_drafts WHERE merchant_id=ANY(shops) ORDER BY app_id FOR UPDATE;
  PERFORM 1 FROM merchants WHERE id=ANY(shops) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM apps WHERE merchant_id=ANY(shops) ORDER BY id FOR UPDATE;
  PERFORM 1 FROM wallets WHERE merchant_id=ANY(shops) ORDER BY merchant_id FOR UPDATE;

  problem := CASE
    WHEN EXISTS (SELECT FROM merchant_members WHERE merchant_id=ANY(shops) AND user_id<>p_user)
      THEN 'Cửa hàng còn người khác. Hãy dùng Khóa tài khoản.'
    WHEN EXISTS (SELECT FROM merchant_invites WHERE email=u.email AND accepted_at IS NULL
                 AND revoked_at IS NULL AND expires_at>clock_timestamp() AND merchant_id<>ALL(shops))
      THEN 'Member còn lời mời vào cửa hàng khác. Hãy dùng Khóa tài khoản.'
    WHEN EXISTS (SELECT FROM app_releases WHERE merchant_id=ANY(shops))
      THEN 'Cửa hàng đã từng xuất bản. Hãy dùng Khóa tài khoản.'
    WHEN u.plan_key<>'free' OR EXISTS (SELECT FROM merchants WHERE id=ANY(shops) AND plan_key<>'free')
      THEN 'Member hoặc cửa hàng có gói trả phí. Hãy dùng Khóa tài khoản.'
    WHEN EXISTS (SELECT FROM wallets WHERE merchant_id=ANY(shops) AND balance<>0)
      OR EXISTS (SELECT FROM credit_ledger WHERE merchant_id=ANY(shops))
      OR EXISTS (SELECT FROM addon_orders WHERE merchant_id=ANY(shops))
      THEN 'Ví có số dư, giao dịch Credit hoặc đơn tiện ích. Hãy dùng Khóa tài khoản.'
    -- Khoản chờ xem lại chưa gắn cửa hàng nên không khóa ngoại nào thấy; xóa ví là hết chỗ gán tiền (S555).
    -- Bỏ dấu cách và chữ thường như khi đọc mã nạp từ nội dung chuyển khoản.
    WHEN EXISTS (SELECT FROM platform_bank_transactions t JOIN wallets w
                   ON strpos(regexp_replace(upper(t.content),'[^A-Z0-9]','','g'), w.topup_code) > 0
                 WHERE w.merchant_id=ANY(shops) AND t.review IS NOT NULL AND t.merchant_id IS NULL AND t.resolution IS NULL)
      THEN 'Còn khoản chuyển tiền chờ xem lại. Hãy xử lý khoản đó trước, hoặc dùng Khóa tài khoản.'
    WHEN EXISTS (SELECT FROM security_events WHERE user_id=p_user AND merchant_id IS NOT NULL)
      THEN 'Member có lịch sử hoạt động tại cửa hàng. Hãy dùng Khóa tài khoản.'
  END;
  IF problem IS NOT NULL THEN RAISE EXCEPTION '%',problem USING ERRCODE='PA007'; END IF;

  -- Phần cấp bù khi hạ mức Miễn phí (065) không phải dữ liệu member tạo ra: không được chặn việc xóa.
  DELETE FROM entitlements WHERE merchant_id=ANY(shops) AND source='legacy';

  -- Chỉ cho dọn thông tin đăng nhập cá nhân, quan hệ sở hữu đã kiểm, ghi chú của đội về người này, app nháp,
  -- ảnh, ví trống và phần cửa hàng tự soạn trước khi mở bán: đăng ký theo mẫu là đã có sẵn nội dung. Sự kiện cá nhân giữ lại với user_id NULL. Kiểm cả FK SET NULL
  -- và FK mới (ví dụ tên miền) trước khi cho phép bất kỳ CASCADE nào.
  FOR fk IN
    SELECT k.confrelid AS parent, n.nspname, r.relname, a.attname, a.atttypid, cardinality(k.conkey) AS cols
      FROM pg_catalog.pg_constraint k
      JOIN pg_catalog.pg_class r ON r.oid=k.conrelid
      JOIN pg_catalog.pg_namespace n ON n.oid=r.relnamespace
      JOIN pg_catalog.pg_attribute a ON a.attrelid=r.oid AND a.attnum=k.conkey[1]
      WHERE k.contype='f' AND k.confrelid IN ('users'::regclass,'merchants'::regclass)
      ORDER BY r.relname,a.attname
  LOOP
    IF fk.nspname<>'public' OR fk.cols<>1 OR fk.atttypid<>'uuid'::regtype THEN
      RAISE EXCEPTION 'Có liên kết dữ liệu chưa được kiểm tra. Hãy dùng Khóa tài khoản.' USING ERRCODE='PA007';
    END IF;
    IF fk.parent='users'::regclass THEN
      CONTINUE WHEN (fk.attname='user_id' AND fk.relname IN ('auth_sessions','account_tokens','recovery_codes',
        'user_identities','oauth_flows','merchant_members','security_events','platform_user_notes','feature_grants'))
        OR (fk.relname='oauth_flows' AND fk.attname='link_user_id');
    ELSE
      CONTINUE WHEN fk.attname='merchant_id' AND fk.relname IN ('apps','merchant_members','media','wallets',
        'content_items','stock_levels','setup_preferences','shop_profiles','shipping_settings','booking_settings',
        'booking_staff','feedback_settings','alert_settings','vouchers','feature_grants');
    END IF;
    EXECUTE format('SELECT EXISTS (SELECT FROM public.%I WHERE %I = ANY($1))',fk.relname,fk.attname)
      INTO in_use USING CASE WHEN fk.parent='users'::regclass THEN ARRAY[p_user] ELSE shops END;
    CONTINUE WHEN NOT in_use;
    problem := CASE
      WHEN fk.relname='orders' THEN 'Cửa hàng có đơn hàng. Hãy dùng Khóa tài khoản.'
      WHEN fk.relname='bookings' THEN 'Cửa hàng có lịch hẹn. Hãy dùng Khóa tài khoản.'
      WHEN fk.relname='customers' THEN 'Cửa hàng có khách hàng. Hãy dùng Khóa tài khoản.'
      WHEN fk.relname='feedback_tickets' THEN 'Còn phản ánh của khách. Hãy dùng Khóa tài khoản.'
      WHEN fk.relname='dossiers' THEN 'Còn hồ sơ cần lưu. Hãy dùng Khóa tài khoản.'
      WHEN fk.relname='platform_bank_transactions' THEN 'Còn khoản nạp liên quan. Hãy dùng Khóa tài khoản.'
      WHEN fk.relname IN ('invoices','invoice_revisions','billing_profiles') THEN 'Còn dữ liệu hóa đơn. Hãy dùng Khóa tài khoản.'
      WHEN fk.relname IN ('payment_accounts','payment_account_history','payment_gateways','payment_actions',
                           'payment_intents','bank_transactions','sepay_status') THEN 'Còn dữ liệu thanh toán. Hãy dùng Khóa tài khoản.'
      WHEN fk.relname IN ('zalo_apps','zalo_checkouts') THEN 'Cửa hàng có kết nối Zalo. Hãy dùng Khóa tài khoản.'
      WHEN fk.relname='merchant_invites' THEN 'Còn dữ liệu lời mời. Hãy dùng Khóa tài khoản.'
      ELSE 'Còn dữ liệu liên kết với tài khoản hoặc cửa hàng. Hãy dùng Khóa tài khoản.'
    END;
    RAISE EXCEPTION '%',problem USING ERRCODE='PA007';
  END LOOP;

  DELETE FROM merchants WHERE id=ANY(shops);
  DELETE FROM users WHERE id=p_user;
  PERFORM platform_log('user.delete','user',p_user,u.email,NULL,
    jsonb_build_object('email',u.email,'name',u.name),NULL,p_reason);
  RETURN shops; -- API chỉ dọn thư mục ảnh sau COMMIT.
END $$;
