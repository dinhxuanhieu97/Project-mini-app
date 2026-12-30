-- S591: giữ kết quả cùng ví và đơn tiện ích.
CREATE TABLE addon_order_requests (
  merchant_id uuid NOT NULL REFERENCES wallets (merchant_id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  addon_key text NOT NULL,
  order_id uuid,
  granted_until timestamptz,
  PRIMARY KEY (merchant_id, request_id),
  CHECK (num_nonnulls(order_id, granted_until) = 1)
);
ALTER TABLE addon_order_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON addon_order_requests USING (merchant_id = current_merchant_id());
GRANT SELECT ON addon_order_requests TO saas_app;

-- Giữ hàm 4 tham số cho API cũ.
CREATE FUNCTION addon_order_open(p_key text, p_price bigint, p_now timestamptz, p_can_topup boolean, p_request uuid, p_method text)
  RETURNS TABLE (order_id uuid, granted_until timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE m uuid := current_merchant_id(); saved addon_order_requests; bal bigint;
BEGIN
  PERFORM wallet_open();
  -- Chờ lượt mua trước ghi xong rồi mới đọc mã.
  SELECT balance INTO bal FROM wallets WHERE merchant_id = m FOR UPDATE;
  SELECT * INTO saved FROM addon_order_requests WHERE merchant_id = m AND request_id = p_request;
  IF FOUND THEN
    IF saved.addon_key IS DISTINCT FROM p_key THEN RAISE EXCEPTION 'request reused' USING ERRCODE = 'CR008'; END IF;
    RETURN QUERY SELECT saved.order_id, saved.granted_until;
    RETURN;
  END IF;

  -- S594: khách chỉ yêu cầu hiện mã chuyển khoản.
  IF p_method = 'bank' AND bal >= p_price THEN
    RAISE EXCEPTION 'payment changed' USING ERRCODE = 'CR009';
  END IF;
  SELECT * INTO order_id, granted_until FROM addon_order_open(p_key, p_price, p_now, p_can_topup);
  IF p_request IS NOT NULL THEN
    INSERT INTO addon_order_requests VALUES (m, p_request, p_key, order_id, granted_until);
  END IF;
  RETURN NEXT;
END $$;
REVOKE ALL ON FUNCTION addon_order_open(text, bigint, timestamptz, boolean, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION addon_order_open(text, bigint, timestamptz, boolean, uuid, text) TO saas_app;

-- S592: khóa cũ chỉ dùng để nhận khoản cần xem lại.
CREATE TABLE platform_retired_keys (
  value_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
ALTER TABLE platform_retired_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON platform_retired_keys FROM PUBLIC, saas_app;

CREATE FUNCTION wallet_retired_key(p_hash text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform_retired_keys WHERE value_hash = p_hash AND expires_at > statement_timestamp())
$$;
REVOKE ALL ON FUNCTION wallet_retired_key(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wallet_retired_key(text) TO saas_app;

CREATE FUNCTION platform_pending_orders() RETURNS integer
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT platform_can('bank.manage') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  RETURN (SELECT count(*)::int FROM addon_orders o WHERE o.status='pending' AND addon_order_state(o)='pending');
END $$;
REVOKE ALL ON FUNCTION platform_pending_orders() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_pending_orders() TO saas_app;

-- S593: khi thêm, đối chiếu cả trường hợp chưa có tài khoản.
CREATE FUNCTION platform_change_bank(p_action text, p_id text, p_account jsonb, p_hash text, p_reason text, p_env jsonb, p_check_add boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE prev platform_bank_accounts; dest platform_bank_accounts; old_data jsonb;
BEGIN
  IF NOT platform_can('bank.manage') OR NOT EXISTS (
    SELECT FROM users WHERE id=current_user_id() AND totp_enabled_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('add','edit','disable') THEN RAISE EXCEPTION 'invalid action'; END IF;

  PERFORM pg_advisory_xact_lock(590,1);
  IF NOT EXISTS (SELECT FROM platform_bank_accounts) AND p_env IS NOT NULL THEN
    IF (p_action <> 'add' OR p_check_add) AND p_id IS DISTINCT FROM 'env' THEN RAISE EXCEPTION 'stale' USING ERRCODE='P0002'; END IF;
    INSERT INTO platform_bank_accounts(bank_code,account_number,account_name,va_number)
      VALUES(p_env->>'bankCode',p_env->>'accountNumber',p_env->>'accountName',p_env->>'vaNumber') RETURNING * INTO prev;
  ELSE
    SELECT * INTO prev FROM platform_bank_accounts WHERE disabled_at IS NULL;
    IF (p_action <> 'add' AND prev.id IS NULL)
       OR ((p_action <> 'add' OR p_check_add) AND p_id IS DISTINCT FROM prev.id::text) THEN
      RAISE EXCEPTION 'stale' USING ERRCODE='P0002';
    END IF;
  END IF;

  IF prev.id IS NOT NULL THEN
    old_data := to_jsonb(prev);
    UPDATE platform_bank_accounts SET disabled_at=clock_timestamp() WHERE id=prev.id RETURNING * INTO dest;
  END IF;
  -- Trước lần sửa đầu, platform_secrets chứa khóa đã đồng bộ từ env.
  DELETE FROM platform_retired_keys WHERE expires_at <= clock_timestamp() OR value_hash = p_hash;
  IF p_action='disable' OR p_hash IS NOT NULL THEN
    INSERT INTO platform_retired_keys(value_hash, expires_at)
      SELECT value_hash, clock_timestamp() + interval '30 days' FROM platform_secrets
      WHERE name='sepay_platform_webhook' AND value_hash IS DISTINCT FROM p_hash
      ON CONFLICT(value_hash) DO UPDATE SET expires_at=excluded.expires_at;
  END IF;
  IF p_action='disable' THEN
    DELETE FROM platform_secrets WHERE name='sepay_platform_webhook';
  ELSE
    IF p_hash IS NOT NULL AND p_hash ~ '^[0-9a-f]{64}$' THEN
      INSERT INTO platform_secrets(name,value_hash) VALUES('sepay_platform_webhook',p_hash)
        ON CONFLICT(name) DO UPDATE SET value_hash=excluded.value_hash, updated_at=clock_timestamp();
    ELSIF p_action <> 'edit' OR p_hash IS NOT NULL OR NOT EXISTS (
      SELECT FROM platform_secrets WHERE name='sepay_platform_webhook'
    ) THEN RAISE EXCEPTION 'missing key' USING ERRCODE='22023';
    END IF;
    INSERT INTO platform_bank_accounts(bank_code,account_number,account_name,va_number)
      VALUES(p_account->>'bankCode',p_account->>'accountNumber',p_account->>'accountName',p_account->>'vaNumber')
      RETURNING * INTO dest;
  END IF;
  PERFORM platform_log('bank.' || p_action,'bank',dest.id,dest.bank_code,NULL,old_data,to_jsonb(dest),p_reason);
END $$;
REVOKE ALL ON FUNCTION platform_change_bank(text,text,jsonb,text,text,jsonb,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_change_bank(text,text,jsonb,text,text,jsonb,boolean) TO saas_app;

-- API cũ chưa gửi tài khoản đang thấy khi thêm.
CREATE OR REPLACE FUNCTION platform_change_bank(p_action text, p_id text, p_account jsonb, p_hash text, p_reason text, p_env jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT platform_change_bank(p_action, p_id, p_account, p_hash, p_reason, p_env, false)
$$;
REVOKE ALL ON FUNCTION platform_change_bank(text,text,jsonb,text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_change_bank(text,text,jsonb,text,text,jsonb) TO saas_app;

-- S595: SePay có thể chỉ gửi mã nạp trong trường code.
ALTER TABLE platform_bank_transactions ADD COLUMN topup_codes text[] NOT NULL DEFAULT '{}';

CREATE OR REPLACE FUNCTION wallet_topup(p_key text, p_txn text, p_account text, p_expected_account text, p_amount bigint, p_content text,
                             p_reference text, p_at timestamptz, p_codes text[], p_vat numeric) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE tx uuid; found_ids uuid[];
  key_hash text := encode(sha256(convert_to('sepay-webhook:v1:' || coalesce(p_key, ''), 'UTF8')), 'hex');
  retired boolean := wallet_retired_key(key_hash);
BEGIN
  IF NOT retired AND NOT EXISTS (SELECT 1 FROM platform_secrets WHERE name = 'sepay_platform_webhook' AND value_hash = key_hash) THEN
    RAISE EXCEPTION 'bad webhook key' USING ERRCODE = '28000';
  END IF;
  IF p_amount <= 0 THEN RETURN 'ignored'; END IF;
  INSERT INTO platform_bank_transactions (provider_txn_id, account_number, amount, content, reference_code, transaction_at, topup_codes)
    VALUES (p_txn, p_account, p_amount, p_content, p_reference, p_at, coalesce(p_codes, '{}'))
    ON CONFLICT (account_number, provider_txn_id) DO NOTHING RETURNING id INTO tx;
  IF tx IS NULL THEN RETURN 'duplicate'; END IF;
  IF retired OR p_account IS DISTINCT FROM p_expected_account THEN
    UPDATE platform_bank_transactions SET review = 'OTHER_ACCOUNT' WHERE id = tx; RETURN 'OTHER_ACCOUNT';
  END IF;
  SELECT array_agg(merchant_id ORDER BY merchant_id) INTO found_ids FROM wallets WHERE topup_code = ANY (p_codes);
  IF coalesce(cardinality(found_ids), 0) <> 1 THEN
    UPDATE platform_bank_transactions SET review = CASE WHEN found_ids IS NULL THEN 'UNMATCHED' ELSE 'AMBIGUOUS' END WHERE id = tx;
    RETURN CASE WHEN found_ids IS NULL THEN 'UNMATCHED' ELSE 'AMBIGUOUS' END;
  END IF;
  IF p_amount < credit_vnd() THEN
    UPDATE platform_bank_transactions SET review = 'TOO_SMALL' WHERE id = tx; RETURN 'TOO_SMALL';
  END IF;
  -- Xóa member có thể đang giữ khóa sau khi ta đọc mã ví. Chờ kết quả trước khi
  -- gán tiền: nếu cửa hàng đã biến mất, vẫn giữ giao dịch cho đội đối soát.
  PERFORM 1 FROM merchants WHERE id=found_ids[1] FOR KEY SHARE;
  IF NOT FOUND THEN
    UPDATE platform_bank_transactions SET review='UNMATCHED' WHERE id=tx;
    RETURN 'UNMATCHED';
  END IF;
  UPDATE platform_bank_transactions SET merchant_id = found_ids[1] WHERE id = tx;
  PERFORM wallet_credit_tx(tx, found_ids[1], p_vat, 'sepay:' || p_account || ':' || p_txn, 'bằng chuyển khoản');
  RETURN 'credited';
END $$;
REVOKE ALL ON FUNCTION wallet_topup(text, text, text, text, bigint, text, text, timestamptz, text[], numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wallet_topup(text, text, text, text, bigint, text, text, timestamptz, text[], numeric) TO saas_app;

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
    -- Dòng cũ chưa lưu mã, vẫn dò nội dung chuyển khoản.
    WHEN EXISTS (SELECT FROM platform_bank_transactions t JOIN wallets w
                   ON w.topup_code = ANY(t.topup_codes)
                   OR strpos(regexp_replace(upper(t.content),'[^A-Z0-9]','','g'), w.topup_code) > 0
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
        OR (fk.relname='platform_miniapps' AND fk.attname IN ('assignee_id','updated_by'))
        OR (fk.relname='oauth_flows' AND fk.attname='link_user_id');
    ELSE
      CONTINUE WHEN fk.attname='merchant_id' AND fk.relname IN ('apps','merchant_members','media','wallets',
        'content_items','stock_levels','setup_preferences','shop_profiles','shipping_settings','booking_settings',
        'booking_staff','feedback_settings','alert_settings','vouchers','feature_grants','platform_miniapps');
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
REVOKE ALL ON FUNCTION platform_delete_member(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_delete_member(uuid,text,text) TO saas_app;
