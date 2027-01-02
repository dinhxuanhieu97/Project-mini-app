-- S620: cài riêng shop/tài khoản > chủ nền tảng đang hoạt động > gói.
-- source=default giữ tương thích schema và giao diện quản trị, không giả làm cài riêng.
CREATE OR REPLACE FUNCTION feature_decisions(p_shop uuid) RETURNS TABLE(feature text,enabled boolean,source text,expires_at timestamptz)
  LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT DISTINCT ON (k) k,v,origin,until_at FROM (
    SELECT g.feature AS k, g.enabled AS v, CASE WHEN g.merchant_id IS NULL THEN 'user' ELSE 'shop' END AS origin,
           g.expires_at AS until_at, CASE WHEN g.merchant_id IS NULL THEN 2 ELSE 1 END AS priority
      FROM feature_grants g WHERE (g.merchant_id=p_shop OR g.user_id=feature_owner(p_shop))
        AND g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at>now())
    UNION ALL
    SELECT k, true, 'default', NULL, 3
      FROM unnest(ARRAY['bookings','vouchers','feedback','dossiers','stock','product_csv','customers_export','members','wallet_gateways']::text[]) k
      WHERE EXISTS (SELECT 1 FROM platform_admins a JOIN users u ON u.id=a.user_id
        WHERE a.user_id=feature_owner(p_shop) AND a.role='SUPER' AND u.disabled_at IS NULL)
    UNION ALL
    SELECT f.key, f.value::boolean, 'plan', NULL, 4
      FROM merchants m JOIN plans p ON p.key=m.plan_key CROSS JOIN LATERAL jsonb_each(p.features) f
      WHERE m.id=p_shop AND jsonb_typeof(f.value)='boolean'
  ) choices ORDER BY k,priority
$$;
