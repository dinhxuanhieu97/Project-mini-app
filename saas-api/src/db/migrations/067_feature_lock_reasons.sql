-- Chỉ nêu lý do chung cho tính năng bị tắt của cửa hàng trong phiên.
-- Dùng lại thứ tự ưu tiên và thời hạn ở 061, không lộ ghi chú hay chủ tài khoản.
CREATE FUNCTION shop_feature_lock_reasons() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(feature, CASE WHEN source = 'plan' THEN 'plan' ELSE 'admin' END), '{}')
  FROM feature_decisions(current_merchant_id())
  WHERE NOT enabled
$$;
REVOKE ALL ON FUNCTION shop_feature_lock_reasons() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION shop_feature_lock_reasons() TO saas_app;
