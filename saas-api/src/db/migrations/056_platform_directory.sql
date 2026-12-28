-- BR-A11. Không cấp quyền đọc bổ sung trên bảng đăng nhập hay dữ liệu kinh doanh của shop.
CREATE FUNCTION platform_providers(p_user uuid) RETURNS text[]
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT platform_can('customers.read') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  RETURN ARRAY(SELECT provider FROM user_identities WHERE user_id=p_user ORDER BY provider);
END $$;

CREATE FUNCTION platform_overview() RETURNS TABLE(
  "newUsers" bigint, published bigint, expiring bigint, unmatched bigint, "oldestDays" integer,
  pending bigint, overdue bigint, "monthVnd" numeric, credits numeric)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT platform_can('overview.read') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  IF platform_can('customers.read') THEN
    SELECT count(*) INTO "newUsers" FROM users WHERE created_at >= now()-interval '7 days';
    SELECT count(*) INTO published FROM merchants m JOIN apps a ON a.merchant_id=m.id
      WHERE m.status='active' AND a.kind='miniapp' AND a.published_release_id IS NOT NULL;
    SELECT count(*) INTO expiring FROM merchants WHERE status <> 'deleted'
      AND plan_expires_at > now() AND plan_expires_at <= now()+interval '7 days';
  END IF;
  IF platform_can('money.read') THEN
    SELECT count(*), coalesce(floor(extract(epoch FROM now()-min(received_at))/86400),0)::int
      INTO unmatched,"oldestDays" FROM platform_bank_transactions
      WHERE review IS NOT NULL AND resolution IS NULL AND merchant_id IS NULL;
    SELECT count(*), count(*) FILTER (WHERE created_at <= now()-interval '24 hours') INTO pending,overdue
      FROM invoices WHERE status='PENDING';
    SELECT coalesce(sum(total_vnd),0) INTO "monthVnd" FROM invoices
      WHERE paid_at >= (date_trunc('month',now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')
        AND paid_at <= now();
    SELECT coalesce(sum(balance),0) INTO credits FROM wallets;
  END IF;
  RETURN NEXT;
END $$;
REVOKE ALL ON FUNCTION platform_providers(uuid), platform_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_providers(uuid), platform_overview() TO saas_app;
CREATE INDEX users_directory_idx ON users(created_at DESC,id DESC);
CREATE INDEX merchants_directory_idx ON merchants(created_at DESC,id DESC);
