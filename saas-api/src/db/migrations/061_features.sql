-- BR-A10. Giữ nguyên chữ ký và quyền thực thi của các hàm đã có.
CREATE OR REPLACE FUNCTION platform_can(p_perm text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT current_setting('app.platform', true) IS NOT DISTINCT FROM 'on' AND EXISTS (
    SELECT 1 FROM platform_admins a JOIN users u ON u.id = a.user_id
    WHERE a.user_id = current_user_id() AND u.disabled_at IS NULL
      AND (u.totp_enabled_at IS NOT NULL OR (SELECT NOT s.require_2fa FROM platform_settings s)) AND (
      p_perm IN ('overview.read','customers.read','plans.read','ops.read','money.read','money.settle','money.adjust',
                 'customers.support','customers.lock','customers.reset_2fa','customers.delete','plans.grant','data_requests.manage')
      OR (a.role = 'SUPER' AND p_perm IN ('plans.manage','staff.manage','audit.read','ops.notice'))
    )
  )
$$;

CREATE OR REPLACE FUNCTION platform_log(p_action text, p_type text, p_target uuid, p_label text, p_shop uuid,
                             p_before jsonb, p_after jsonb, p_reason text, p_cli boolean DEFAULT false) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE actor uuid; email_at_time text; role_at_time text; addr text;
BEGIN
  IF p_cli THEN
    email_at_time := session_user;
    role_at_time := 'CLI';
    addr := coalesce(host(inet_client_addr()), 'local');
  ELSE
    actor := current_user_id();
    SELECT u.email, a.role INTO STRICT email_at_time, role_at_time
      FROM platform_admins a JOIN users u ON u.id = a.user_id WHERE a.user_id = actor FOR SHARE OF a;
    -- Kiểm lại sau khi khóa vai trò để không ghi theo quyền đã bị thu trong lúc chờ khóa.
    IF NOT platform_can(CASE
      WHEN p_action IN ('topup.assign','topup.close','invoice.issue','invoice.revise') THEN 'money.settle'
      WHEN p_action IN ('staff.add','staff.change','staff.remove','security.require_2fa') THEN 'staff.manage'
      WHEN p_action IN ('auth.login','auth.logout','account.name','account.password','account.session','account.sessions',
                        'account.2fa_on','account.2fa_off','account.recovery_codes') AND p_target=actor THEN 'overview.read'
      WHEN p_action IN ('user.lock','user.unlock','shop.suspend','shop.resume') THEN 'customers.lock'
      WHEN p_action IN ('user.resend_verification','user.send_password_reset','user.revoke_sessions',
                        'user.note','user.rename','user.request_email','user.resend_email','user.cancel_email') THEN 'customers.support'
      WHEN p_action='feature.set' THEN 'plans.grant'
      WHEN p_action='user.delete' THEN 'customers.delete'
      WHEN p_action='user.reset_2fa' THEN 'customers.reset_2fa'
    END) THEN
      RAISE EXCEPTION 'not platform admin' USING ERRCODE='42501';
    END IF;
    addr := coalesce(nullif(current_setting('app.ip', true), ''), 'unknown');
  END IF;
  INSERT INTO platform_audit_log(actor_id, actor_email, actor_role, action, target_type, target_id,
                                 target_label, merchant_id, before, after, reason, ip)
    VALUES (actor, email_at_time, role_at_time, p_action, p_type, p_target, p_label, p_shop,
            p_before, p_after, btrim(p_reason), addr);
END $$;

ALTER TABLE plans ADD COLUMN features jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(features)='object');

CREATE TABLE feature_grants (
  id uuid PRIMARY KEY,
  feature text NOT NULL CHECK (feature IN ('bookings','vouchers','feedback','dossiers','stock','product_csv','customers_export','wallet_gateways')),
  merchant_id uuid REFERENCES merchants(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL,
  expires_at timestamptz,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 300),
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  CHECK (num_nonnulls(merchant_id,user_id)=1),
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL))
);
CREATE UNIQUE INDEX feature_shop_active ON feature_grants(merchant_id,feature) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX feature_user_active ON feature_grants(user_id,feature) WHERE revoked_at IS NULL;
CREATE INDEX feature_shop_history ON feature_grants(merchant_id) WHERE merchant_id IS NOT NULL;
CREATE INDEX feature_user_history ON feature_grants(user_id) WHERE user_id IS NOT NULL;
ALTER TABLE feature_grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY platform_features_read ON feature_grants FOR SELECT USING ((SELECT platform_can('plans.read')));
REVOKE ALL ON feature_grants FROM PUBLIC, saas_app;
GRANT SELECT ON feature_grants TO saas_app;

-- Dùng chung thứ tự chủ với localeOfShop. Hai hàm nội bộ chỉ gọi từ hàm đã kiểm ngữ cảnh.
CREATE FUNCTION feature_owner(p_shop uuid) RETURNS uuid
  LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT user_id FROM merchant_members WHERE merchant_id=p_shop AND role='OWNER' ORDER BY created_at,user_id LIMIT 1
$$;
REVOKE ALL ON FUNCTION feature_owner(uuid) FROM PUBLIC, saas_app;

CREATE FUNCTION feature_decisions(p_shop uuid) RETURNS TABLE(feature text,enabled boolean,source text,expires_at timestamptz)
  LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT DISTINCT ON (k) k,v,origin,until_at FROM (
    SELECT g.feature AS k, g.enabled AS v, CASE WHEN g.merchant_id IS NULL THEN 'user' ELSE 'shop' END AS origin,
           g.expires_at AS until_at, CASE WHEN g.merchant_id IS NULL THEN 2 ELSE 1 END AS priority
      FROM feature_grants g WHERE (g.merchant_id=p_shop OR g.user_id=feature_owner(p_shop))
        AND g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at>now())
    UNION ALL
    SELECT f.key, f.value::boolean, 'plan', NULL, 3
      FROM merchants m JOIN plans p ON p.key=m.plan_key CROSS JOIN LATERAL jsonb_each(p.features) f
      WHERE m.id=p_shop AND jsonb_typeof(f.value)='boolean'
  ) choices ORDER BY k,priority
$$;
REVOKE ALL ON FUNCTION feature_decisions(uuid) FROM PUBLIC, saas_app;

CREATE FUNCTION shop_feature_overrides() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(feature,enabled),'{}') FROM feature_decisions(current_merchant_id())
$$;
REVOKE ALL ON FUNCTION shop_feature_overrides() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION shop_feature_overrides() TO saas_app;

CREATE FUNCTION platform_features(p_shop uuid, p_user uuid)
  RETURNS TABLE(id uuid,name text,decisions jsonb)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT platform_can('plans.read') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  IF num_nonnulls(p_shop,p_user)<>1 THEN RAISE EXCEPTION 'invalid target' USING ERRCODE='22023'; END IF;
  IF p_user IS NOT NULL THEN
    PERFORM 1 FROM users u WHERE u.id=p_user;
    IF NOT FOUND THEN RAISE NO_DATA_FOUND; END IF;
  END IF;
  RETURN QUERY
    SELECT m.id,m.name,(SELECT jsonb_object_agg(d.feature,jsonb_build_object('enabled',d.enabled,'source',d.source,'expiresAt',d.expires_at))
                        FROM feature_decisions(m.id) d)
      FROM merchants m
      WHERE m.id=p_shop OR (p_user IS NOT NULL AND m.status<>'deleted' AND m.id IN
        (SELECT mm.merchant_id FROM merchant_members mm WHERE mm.user_id=p_user AND mm.role='OWNER')
        AND feature_owner(m.id)=p_user)
      ORDER BY m.name,m.id;
  IF p_shop IS NOT NULL AND NOT FOUND THEN RAISE NO_DATA_FOUND; END IF;
END $$;
REVOKE ALL ON FUNCTION platform_features(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_features(uuid,uuid) TO saas_app;

CREATE FUNCTION platform_set_feature(p_shop uuid,p_user uuid,p_key text,p_enabled boolean,p_expires timestamptz,p_reason text)
  RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE label text; old_value jsonb; new_value jsonb;
BEGIN
  IF NOT platform_can('plans.grant') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  IF num_nonnulls(p_shop,p_user)<>1 OR p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 300 THEN
    RAISE EXCEPTION 'invalid grant' USING ERRCODE='22023';
  END IF;
  -- Khóa cả khi chưa có dòng cài riêng, cùng thứ tự với xóa member và dọn cửa hàng.
  IF p_shop IS NOT NULL THEN
    SELECT name INTO STRICT label FROM merchants WHERE id=p_shop AND purged_at IS NULL FOR UPDATE;
  ELSE
    SELECT email INTO STRICT label FROM users WHERE id=p_user FOR UPDATE;
  END IF;
  IF p_expires<=clock_timestamp() THEN RAISE EXCEPTION 'invalid expiry' USING ERRCODE='PA008'; END IF;
  UPDATE feature_grants SET revoked_at=clock_timestamp(),revoked_by=current_user_id()
    WHERE (merchant_id=p_shop OR user_id=p_user) AND feature=p_key AND revoked_at IS NULL
    RETURNING jsonb_build_object('feature',feature,'enabled',enabled,'expiresAt',expires_at) INTO old_value;
  IF p_enabled IS NOT NULL THEN
    INSERT INTO feature_grants(id,feature,merchant_id,user_id,enabled,expires_at,reason,created_by)
      VALUES(gen_random_uuid(),p_key,p_shop,p_user,p_enabled,p_expires,btrim(p_reason),current_user_id());
  END IF;
  new_value := jsonb_build_object('feature',p_key,'enabled',p_enabled,'expiresAt',CASE WHEN p_enabled IS NOT NULL THEN p_expires END);
  PERFORM platform_log('feature.set',CASE WHEN p_shop IS NULL THEN 'user' ELSE 'shop' END,
                       coalesce(p_shop,p_user),label,p_shop,old_value,new_value,p_reason);
END $$;
REVOKE ALL ON FUNCTION platform_set_feature(uuid,uuid,text,boolean,timestamptz,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_set_feature(uuid,uuid,text,boolean,timestamptz,text) TO saas_app;

-- Lịch sử của member có thêm việc bật, tắt tính năng cho tài khoản đó.
CREATE OR REPLACE FUNCTION platform_user_history(p_user uuid, p_limit integer, p_offset integer)
  RETURNS TABLE(id uuid, "createdAt" timestamptz, action text, actor text, reason text, total bigint)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT platform_can('customers.read') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  RETURN QUERY SELECT l.id, l.created_at, l.action, coalesce(u.name, l.actor_email), l.reason, count(*) OVER ()
    FROM platform_audit_log l LEFT JOIN users u ON u.id=l.actor_id
    WHERE l.target_type='user' AND l.target_id=p_user AND (l.action LIKE 'user.%' OR l.action='feature.set')
    ORDER BY l.created_at DESC, l.id DESC LIMIT p_limit OFFSET p_offset;
END $$;

CREATE OR REPLACE FUNCTION purge_shop_data(p_merchant uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM merchants WHERE id = p_merchant AND status = 'deleted' AND purged_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'shop is not waiting to be purged' USING ERRCODE = 'P0002'; END IF;

  DELETE FROM feature_grants WHERE merchant_id = p_merchant;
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
    WHEN EXISTS (SELECT FROM security_events WHERE user_id=p_user AND merchant_id IS NOT NULL)
      THEN 'Member có lịch sử hoạt động tại cửa hàng. Hãy dùng Khóa tài khoản.'
  END;
  IF problem IS NOT NULL THEN RAISE EXCEPTION '%',problem USING ERRCODE='PA007'; END IF;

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
REVOKE ALL ON FUNCTION platform_delete_member(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_delete_member(uuid,text,text) TO saas_app;

-- Giữ nguyên quy tắc nạp ở 021, chỉ kiểm lại cửa hàng trước khi gán.
CREATE OR REPLACE FUNCTION wallet_topup(p_key text, p_txn text, p_account text, p_expected_account text, p_amount bigint, p_content text,
                             p_reference text, p_at timestamptz, p_codes text[], p_vat numeric) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE tx uuid; found_ids uuid[];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM platform_secrets WHERE name = 'sepay_platform_webhook'
                 AND value_hash = encode(sha256(convert_to('sepay-webhook:v1:' || coalesce(p_key, ''), 'UTF8')), 'hex')) THEN
    RAISE EXCEPTION 'bad webhook key' USING ERRCODE = '28000';
  END IF;
  IF p_amount <= 0 THEN RETURN 'ignored'; END IF;
  INSERT INTO platform_bank_transactions (provider_txn_id, account_number, amount, content, reference_code, transaction_at)
    VALUES (p_txn, p_account, p_amount, p_content, p_reference, p_at)
    ON CONFLICT (account_number, provider_txn_id) DO NOTHING RETURNING id INTO tx;
  IF tx IS NULL THEN RETURN 'duplicate'; END IF;
  IF p_account <> p_expected_account THEN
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
