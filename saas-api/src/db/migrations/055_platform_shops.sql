-- BR-A08. Đọc danh sách chủ trong cùng giao dịch, gửi thư sau khi commit.
ALTER TABLE merchants ADD COLUMN suspended_at timestamptz, ADD COLUMN suspended_reason text;
ALTER POLICY platform_admin_read ON merchants USING ((SELECT platform_can('customers.read')));
CREATE POLICY platform_members_read ON merchant_members FOR SELECT USING ((SELECT platform_can('customers.read')));
CREATE POLICY platform_apps_read ON apps FOR SELECT USING ((SELECT platform_can('customers.read')));

CREATE FUNCTION platform_suspend_shop(p_shop uuid,p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE m merchants;
BEGIN
  IF NOT platform_can('customers.lock') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO STRICT m FROM merchants WHERE id=p_shop FOR UPDATE;
  IF m.status <> 'active' THEN RAISE EXCEPTION 'not active' USING ERRCODE='PA003'; END IF;
  UPDATE merchants SET status='suspended', suspended_at=clock_timestamp(), suspended_reason=btrim(p_reason) WHERE id=p_shop;
  PERFORM platform_log('shop.suspend','shop',p_shop,m.name,p_shop,'{"status":"active"}','{"status":"suspended"}',p_reason);
END $$;

CREATE FUNCTION platform_resume_shop(p_shop uuid,p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE m merchants;
BEGIN
  IF NOT platform_can('customers.lock') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO STRICT m FROM merchants WHERE id=p_shop FOR UPDATE;
  IF m.status <> 'suspended' THEN RAISE EXCEPTION 'not suspended' USING ERRCODE='PA003'; END IF;
  UPDATE merchants SET status='active', suspended_at=NULL, suspended_reason=NULL WHERE id=p_shop;
  PERFORM platform_log('shop.resume','shop',p_shop,m.name,p_shop,'{"status":"suspended"}','{"status":"active"}',p_reason);
END $$;
REVOKE ALL ON FUNCTION platform_suspend_shop(uuid,text),platform_resume_shop(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_suspend_shop(uuid,text),platform_resume_shop(uuid,text) TO saas_app;
