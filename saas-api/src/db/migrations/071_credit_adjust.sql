-- BR-A06. Cả cộng và trừ đều dùng hạn mức của người làm.
ALTER TABLE platform_settings
  ADD COLUMN adjust_max_once integer NOT NULL DEFAULT 1000,
  ADD COLUMN adjust_max_day integer NOT NULL DEFAULT 5000,
  ADD CONSTRAINT adjust_limits CHECK (0 <= adjust_max_once AND adjust_max_once <= adjust_max_day AND adjust_max_day <= 1000000);

CREATE UNIQUE INDEX credit_ledger_adjust_once ON credit_ledger (ref) WHERE kind='adjust';
CREATE UNIQUE INDEX platform_adjust_request ON platform_audit_log (target_id) WHERE action='credit.adjust';

CREATE OR REPLACE FUNCTION platform_can(p_perm text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT current_setting('app.platform', true) IS NOT DISTINCT FROM 'on' AND EXISTS (
    SELECT 1 FROM platform_admins a JOIN users u ON u.id = a.user_id
    WHERE a.user_id = current_user_id() AND u.disabled_at IS NULL
      AND (u.totp_enabled_at IS NOT NULL OR (SELECT NOT s.require_2fa FROM platform_settings s)) AND (
      p_perm IN ('overview.read','customers.read','plans.read','ops.read','money.read','money.settle','money.adjust',
                 'customers.support','customers.lock','customers.reset_2fa','customers.delete','plans.grant','data_requests.manage')
      OR (a.role = 'SUPER' AND p_perm IN ('money.limits','bank.manage','plans.manage','staff.manage','audit.read','ops.notice'))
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

-- Chỉ hàm nội bộ được chọn cửa hàng khi mở ví.
CREATE FUNCTION wallet_ensure(m uuid) RETURNS wallets
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE w wallets;
BEGIN
  IF m IS NULL THEN RAISE EXCEPTION 'no merchant' USING ERRCODE = '42501'; END IF;
  SELECT * INTO w FROM wallets WHERE merchant_id = m;
  WHILE NOT FOUND LOOP
    BEGIN
      INSERT INTO wallets (merchant_id, topup_code)
        VALUES (m, 'NAP' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)))
        ON CONFLICT (merchant_id) DO NOTHING;
    EXCEPTION WHEN unique_violation THEN NULL; -- trùng mã nạp (rất hiếm): thử mã khác
    END;
    SELECT * INTO w FROM wallets WHERE merchant_id = m;
  END LOOP;
  RETURN w;
END $$;

CREATE OR REPLACE FUNCTION wallet_open() RETURNS wallets
  LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT wallet_ensure(current_merchant_id())
$$;
REVOKE ALL ON FUNCTION wallet_ensure(uuid), wallet_open() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION wallet_open() TO saas_app;

CREATE FUNCTION platform_set_adjust_limits(p_once integer, p_day integer, p_reason text, p_seen_once integer, p_seen_day integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE s platform_settings;
BEGIN
  IF NOT platform_can('money.limits') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO STRICT s FROM platform_settings FOR UPDATE;
  IF (s.adjust_max_once,s.adjust_max_day) IS DISTINCT FROM (p_seen_once,p_seen_day) THEN
    RAISE EXCEPTION 'limits changed' USING ERRCODE='CR002';
  END IF;
  UPDATE platform_settings SET adjust_max_once=p_once, adjust_max_day=p_day, updated_at=clock_timestamp();
  PERFORM platform_log('credit.limits','settings',s.id,'Credit',NULL,
    jsonb_build_object('once',s.adjust_max_once,'day',s.adjust_max_day),
    jsonb_build_object('once',p_once,'day',p_day),p_reason);
END $$;

-- Nhật ký giữ nguyên cả khi gỡ người làm hoặc xóa cửa hàng.
CREATE FUNCTION platform_adjust_used(p_at timestamptz) RETURNS bigint
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(sum(abs((a.after->>'delta')::integer)),0)
    FROM platform_audit_log a WHERE a.action='credit.adjust' AND a.actor_id=current_user_id()
    AND a.created_at >= date_trunc('day',p_at,'Asia/Ho_Chi_Minh')
    AND a.created_at < date_trunc('day',p_at,'Asia/Ho_Chi_Minh') + interval '24 hours'
$$;
REVOKE ALL ON FUNCTION platform_adjust_used(timestamptz) FROM PUBLIC;

CREATE FUNCTION platform_credit_limits() RETURNS TABLE("once" integer, "day" integer, "usedToday" bigint, unlimited boolean)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT platform_can('money.read') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  RETURN QUERY SELECT adjust_max_once, adjust_max_day, platform_adjust_used(clock_timestamp()), platform_can('money.limits')
    FROM platform_settings;
END $$;

CREATE FUNCTION platform_adjust_credit(p_shop uuid, p_delta integer, p_category text, p_note text, p_reason text, p_client_ref uuid)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  actor uuid := current_user_id(); prev platform_audit_log; s platform_settings;
  shop_name text; bal bigint; remaining bigint; is_super boolean;
BEGIN
  IF NOT platform_can('money.adjust') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF p_client_ref IS NULL OR p_delta IS NULL OR p_delta=0 OR p_category IS NULL
    OR p_category NOT IN ('COMPENSATION','PROMOTION','CORRECTION','OTHER')
    OR coalesce(char_length(btrim(p_note)),0) NOT BETWEEN 1 AND 200
    OR coalesce(char_length(btrim(p_reason)),0) NOT BETWEEN 1 AND 300 THEN
    RAISE EXCEPTION 'invalid adjustment' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(710,hashtext(actor::text));
  PERFORM pg_advisory_xact_lock(711,hashtext(p_client_ref::text));
  SELECT * INTO prev FROM platform_audit_log WHERE action='credit.adjust' AND target_id=p_client_ref;
  IF FOUND THEN
    IF prev.actor_id IS DISTINCT FROM actor OR prev.merchant_id IS DISTINCT FROM p_shop
      OR (prev.after->>'delta')::integer <> p_delta OR prev.after->>'category' <> p_category
      OR prev.after->>'note' <> btrim(p_note) OR prev.reason <> btrim(p_reason) THEN
      RAISE EXCEPTION 'request conflict' USING ERRCODE='CR003';
    END IF;
    RETURN (prev.after->>'balance')::bigint;
  END IF;

  SELECT name INTO shop_name FROM merchants WHERE id=p_shop AND status<>'deleted' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'shop missing' USING ERRCODE='P0002'; END IF;
  PERFORM wallet_ensure(p_shop);
  SELECT balance INTO STRICT bal FROM wallets WHERE merchant_id=p_shop FOR UPDATE;
  SELECT role='SUPER' INTO STRICT is_super FROM platform_admins WHERE user_id=actor FOR SHARE;
  SELECT * INTO STRICT s FROM platform_settings FOR SHARE;
  IF abs(p_delta::bigint) > (CASE WHEN is_super THEN 1000000 ELSE s.adjust_max_once END) THEN
    RAISE EXCEPTION 'once limit' USING ERRCODE='CR004';
  END IF;
  IF NOT is_super THEN
    remaining := greatest(0,s.adjust_max_day-platform_adjust_used(clock_timestamp()));
    IF abs(p_delta)>remaining THEN RAISE EXCEPTION 'day limit' USING ERRCODE='CR005', DETAIL=remaining::text; END IF;
  END IF;
  bal := wallet_post(p_shop,p_delta,'adjust','adjust:' || p_client_ref,btrim(p_note));
  PERFORM platform_log('credit.adjust','credit_adjustment',p_client_ref,shop_name,p_shop,
    jsonb_build_object('balance',bal-p_delta),
    jsonb_build_object('balance',bal,'delta',p_delta,'category',p_category,'note',btrim(p_note)),p_reason);
  RETURN bal;
END $$;

-- Không trả mã giao dịch, thông tin ngân hàng hay lý do nội bộ.
CREATE FUNCTION platform_shop_ledger(p_shop uuid, p_page integer, p_size integer) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n integer; actual integer; entries jsonb;
BEGIN
  IF NOT platform_can('money.read') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT FROM merchants WHERE id=p_shop) THEN RAISE EXCEPTION 'shop missing' USING ERRCODE='P0002'; END IF;
  SELECT count(*) INTO n FROM credit_ledger WHERE merchant_id=p_shop;
  actual := least(p_page,greatest(1,(n+p_size-1)/p_size));
  SELECT jsonb_agg(l ORDER BY l."createdAt" DESC,l.id DESC) INTO entries FROM (
    SELECT id, delta, balance_after AS "balanceAfter", kind, CASE WHEN kind='adjust' THEN note END AS note, created_at AS "createdAt"
    FROM credit_ledger WHERE merchant_id=p_shop ORDER BY created_at DESC,id DESC LIMIT p_size OFFSET (actual-1)*p_size
  ) l;
  RETURN jsonb_build_object('page',actual,'size',p_size,'total',n,'items',coalesce(entries,'[]'::jsonb));
END $$;

REVOKE ALL ON FUNCTION platform_set_adjust_limits(integer,integer,text,integer,integer), platform_credit_limits(),
  platform_adjust_credit(uuid,integer,text,text,text,uuid), platform_shop_ledger(uuid,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_set_adjust_limits(integer,integer,text,integer,integer), platform_credit_limits(),
  platform_adjust_credit(uuid,integer,text,text,text,uuid), platform_shop_ledger(uuid,integer,integer) TO saas_app;
