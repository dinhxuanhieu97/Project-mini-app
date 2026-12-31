CREATE OR REPLACE FUNCTION platform_can(p_perm text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT current_setting('app.platform', true) IS NOT DISTINCT FROM 'on' AND EXISTS (
    SELECT 1 FROM platform_admins a JOIN users u ON u.id = a.user_id
    WHERE a.user_id = current_user_id() AND u.disabled_at IS NULL
      AND (u.totp_enabled_at IS NOT NULL OR (SELECT NOT s.require_2fa FROM platform_settings s)) AND (
      p_perm IN ('overview.read','customers.read','plans.read','ops.read','money.read','money.settle','money.adjust',
                 'customers.support','customers.lock','customers.reset_2fa','customers.delete','plans.grant','data_requests.manage')
      OR (a.role = 'SUPER' AND p_perm IN ('money.limits','settings.manage','bank.manage','plans.manage','staff.manage','audit.read','ops.notice'))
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
      WHEN p_action='credit.adjust' THEN 'money.adjust'
      WHEN p_action='credit.limits' THEN 'money.limits'
      WHEN p_action IN ('sales.support','sales.features','sales.addons','sales.free-plan') THEN 'settings.manage'
      WHEN p_action IN ('topup.assign','topup.close','invoice.issue','invoice.revise') THEN 'money.settle'
      WHEN p_action IN ('bank.add','bank.edit','bank.disable') THEN 'bank.manage'
      WHEN p_action IN ('staff.add','staff.change','staff.remove','security.require_2fa') THEN 'staff.manage'
      WHEN p_action IN ('auth.login','auth.logout','account.name','account.password','account.session','account.sessions',
                        'account.2fa_on','account.2fa_off','account.recovery_codes') AND p_target=actor THEN 'overview.read'
      WHEN p_action IN ('user.lock','user.unlock','shop.suspend','shop.resume') THEN 'customers.lock'
      WHEN p_action IN ('miniapp.support','user.resend_verification','user.send_password_reset','user.revoke_sessions',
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

REVOKE ALL ON FUNCTION platform_can(text), platform_log(text,text,uuid,text,uuid,jsonb,jsonb,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_can(text) TO saas_app;

-- Một phiên bản chung cho cả bốn nhóm.
CREATE TABLE sales_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version integer NOT NULL DEFAULT 1,
  hotline text NOT NULL DEFAULT '' CHECK (hotline = '' OR hotline ~ '^((0|\+84)([35789][0-9]{8}|2[0-9]{9})|1[89]00[0-9]{4}([0-9]{2})?)$'),
  zalo text NOT NULL DEFAULT '' CHECK (length(zalo) <= 255 AND (zalo = '' OR
    zalo ~ '^((0|\+84)[35789][0-9]{8}|https://(oa\.)?zalo\.me/[a-zA-Z0-9][a-zA-Z0-9._/-]*)$')),
  email text NOT NULL DEFAULT '' CHECK (length(email) <= 254 AND (email = '' OR
    email ~ '^[A-Za-z0-9_+''%-]+(\.[A-Za-z0-9_+''%-]+)*@([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$')),
  discount24 integer NOT NULL DEFAULT 10 CHECK (discount24 BETWEEN 0 AND 50),
  open_limits jsonb NOT NULL DEFAULT '{"items.product":100,"items.branch":1}'
);
CREATE UNIQUE INDEX sales_settings_one ON sales_settings ((true));
INSERT INTO sales_settings DEFAULT VALUES;

CREATE TABLE sales_features (
  key text PRIMARY KEY,
  price_credit integer NOT NULL CHECK (price_credit BETWEEN 1 AND 1000000),
  visible boolean NOT NULL,
  sort_order integer NOT NULL
);
INSERT INTO sales_features VALUES
  ('members',600,true,1), ('wallet_gateways',1200,true,2), ('minichat',1200,false,3),
  ('loyalty',2400,false,4), ('minigame',2400,false,5), ('affiliate',2900,false,6);
REVOKE ALL ON sales_settings, sales_features FROM PUBLIC, saas_app;

CREATE FUNCTION public_sales_info() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'support', jsonb_build_object('hotline',hotline,'zalo',zalo,'email',email),
    'discount24', discount24,
    'features', coalesce((SELECT jsonb_object_agg(key,jsonb_build_object('priceCredit',price_credit,'months',12))
                          FROM sales_features WHERE visible), '{}'::jsonb))
  FROM sales_settings
$$;
REVOKE ALL ON FUNCTION public_sales_info() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public_sales_info() TO saas_app;

CREATE FUNCTION sales_snapshot() RETURNS jsonb
  LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'version', s.version,
    'support', jsonb_build_object('hotline',s.hotline,'zalo',s.zalo,'email',s.email),
    'discount24', s.discount24,
    'features', (SELECT jsonb_agg(jsonb_build_object('key',key,'priceCredit',price_credit,'visible',visible) ORDER BY sort_order)
                 FROM sales_features),
    'addons', (SELECT jsonb_agg(jsonb_build_object('key',key,'priceCredit',price_credit,'months',months,'active',active)
                              ORDER BY sort_order,key) FROM addons WHERE plan_key IS NULL),
    'freePlan', jsonb_build_object('products',limits->'items.product','branches',limits->'items.branch',
      'storageMb',(limits->>'storage_bytes')::bigint / 1048576,'each',limits->'items.banner'))
  FROM sales_settings s CROSS JOIN plans WHERE key='free'
$$;
REVOKE ALL ON FUNCTION sales_snapshot() FROM PUBLIC;

CREATE FUNCTION platform_sales_settings() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT platform_can('settings.manage') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  RETURN sales_snapshot();
END $$;
REVOKE ALL ON FUNCTION platform_sales_settings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_sales_settings() TO saas_app;

-- Mỗi mức chỉ có một phần bù. Tăng mức chung thì trừ lại phần đã bù.
CREATE UNIQUE INDEX entitlements_legacy ON entitlements (merchant_id,key) WHERE source='legacy';
CREATE FUNCTION sales_free_limits(target jsonb) RETURNS integer
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE old jsonb; k text; delta bigint; n integer := 0;
BEGIN
  -- Chặn tạo cửa hàng, đổi gói trong lúc tính phần bù.
  LOCK TABLE merchants IN SHARE ROW EXCLUSIVE MODE;
  SELECT limits INTO STRICT old FROM plans WHERE key='free' FOR UPDATE;
  FOR k IN SELECT jsonb_object_keys(target) LOOP
    delta := (old->>k)::bigint - (target->>k)::bigint;
    IF delta > 0 THEN
      INSERT INTO entitlements (id,merchant_id,key,quota,source)
        SELECT gen_random_uuid(),id,k,delta,'legacy' FROM merchants WHERE plan_key='free' AND purged_at IS NULL
        ON CONFLICT (merchant_id,key) WHERE source='legacy' DO UPDATE SET quota=entitlements.quota + excluded.quota;
      GET DIAGNOSTICS n = ROW_COUNT;
    ELSIF delta < 0 THEN
      DELETE FROM entitlements e USING merchants m WHERE e.merchant_id=m.id AND m.plan_key='free'
        AND e.source='legacy' AND e.key=k AND e.quota <= -delta;
      UPDATE entitlements e SET quota=e.quota+delta FROM merchants m WHERE e.merchant_id=m.id AND m.plan_key='free'
        AND e.source='legacy' AND e.key=k;
    END IF;
  END LOOP;
  UPDATE plans SET limits=old || target WHERE key='free';
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION sales_free_limits(jsonb) FROM PUBLIC;

-- Như 065, dùng chung khóa và cách cấp bù với màn hình của Own.
CREATE OR REPLACE FUNCTION plans_open_sale() RETURNS integer
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE s sales_settings; target jsonb; prev jsonb; n integer := 0;
BEGIN
  SELECT * INTO STRICT s FROM sales_settings FOR UPDATE;
  SELECT jsonb_object_agg(t.key,t.value) INTO target FROM plans p, jsonb_each(s.open_limits) t
    WHERE p.key='free' AND (p.limits->>t.key)::bigint > t.value::bigint;
  IF target IS NOT NULL THEN
    prev := sales_snapshot();
    n := sales_free_limits(target);
    UPDATE sales_settings SET version=version+1;
    PERFORM platform_log('sales.free-plan','settings',s.id,'Miễn phí',NULL,prev,sales_snapshot(),'Mở bán gói',true);
  END IF;
  UPDATE addons SET active = true WHERE plan_key IS NOT NULL;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION plans_open_sale() FROM PUBLIC, saas_app;

CREATE FUNCTION sales_number(v jsonb, minimum integer, maximum integer) RETURNS integer
  LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp AS $$
BEGIN
  IF jsonb_typeof(v) IS DISTINCT FROM 'number' OR v::text !~ '^[0-9]+$' OR v::numeric NOT BETWEEN minimum AND maximum THEN
    RAISE EXCEPTION 'invalid amount' USING ERRCODE='22023';
  END IF;
  RETURN v::integer;
END $$;
REVOKE ALL ON FUNCTION sales_number(jsonb,integer,integer) FROM PUBLIC;

CREATE FUNCTION platform_set_sales_settings(p_group text, p_version integer, p_data jsonb, p_reason text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s sales_settings; prev jsonb; result jsonb; item jsonb; price integer; each_limit integer;
BEGIN
  IF NOT platform_can('settings.manage') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO STRICT s FROM sales_settings FOR UPDATE;
  IF p_version IS DISTINCT FROM s.version THEN RAISE EXCEPTION 'settings changed' USING ERRCODE='SS001'; END IF;
  IF p_reason IS NULL OR p_reason !~ '[^[:space:]]' OR length(btrim(p_reason)) > 300 OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid input' USING ERRCODE='22023';
  END IF;
  prev := sales_snapshot();
  IF p_group='support' THEN
    IF jsonb_typeof(p_data->'hotline') IS DISTINCT FROM 'string' OR jsonb_typeof(p_data->'zalo') IS DISTINCT FROM 'string'
      OR jsonb_typeof(p_data->'email') IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'invalid contact' USING ERRCODE='22023';
    END IF;
    UPDATE sales_settings SET hotline=p_data->>'hotline', zalo=p_data->>'zalo', email=p_data->>'email';
  ELSIF p_group IN ('features','addons') THEN
    IF jsonb_typeof(p_data->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(p_data->'items')=0
      OR jsonb_array_length(p_data->'items') <> (SELECT count(DISTINCT value->>'key') FROM jsonb_array_elements(p_data->'items')) THEN
      RAISE EXCEPTION 'invalid items' USING ERRCODE='22023';
    END IF;
    IF p_group='features' THEN
      UPDATE sales_settings SET discount24=sales_number(p_data->'discount24',0,50);
    END IF;
    FOR item IN SELECT value FROM jsonb_array_elements(p_data->'items') LOOP
      price := sales_number(item->'priceCredit',1,1000000);
      IF p_group='features' THEN
        UPDATE sales_features SET price_credit=price, visible=(item->'visible')::boolean
          WHERE key=item->>'key' AND jsonb_typeof(item->'visible')='boolean';
      ELSE
        UPDATE addons SET price_credit=price, active=(item->'active')::boolean
          WHERE key=item->>'key' AND plan_key IS NULL AND jsonb_typeof(item->'active')='boolean';
      END IF;
      IF NOT FOUND THEN RAISE EXCEPTION 'invalid item' USING ERRCODE='22023'; END IF;
    END LOOP;
  ELSIF p_group='free-plan' THEN
    -- Đủ chỗ cho cả nội dung và ảnh của Kho mẫu.
    each_limit := sales_number(p_data->'each',10,1000000);
    PERFORM sales_free_limits(jsonb_build_object(
      'items.product',sales_number(p_data->'products',10,1000000),
      'items.branch',sales_number(p_data->'branches',1,1000000),
      'storage_bytes',sales_number(p_data->'storageMb',2,1000000)::bigint * 1048576,
      'items.banner',each_limit,'items.service',each_limit,'items.promotion',each_limit,
      'items.post',each_limit,'items.category',each_limit));
  ELSE
    RAISE EXCEPTION 'invalid group' USING ERRCODE='22023';
  END IF;
  UPDATE sales_settings SET version=version+1;
  result := sales_snapshot();
  PERFORM platform_log('sales.' || p_group,'settings',s.id,p_group,NULL,prev,result,p_reason);
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION platform_set_sales_settings(text,integer,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_set_sales_settings(text,integer,jsonb,text) TO saas_app;
