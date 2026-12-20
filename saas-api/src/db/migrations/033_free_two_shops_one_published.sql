-- 033: gói Miễn phí cho làm chủ 2 cửa hàng nhưng chỉ 1 cửa hàng được xuất bản cùng lúc (S318).
-- `published_shops` chỉ hỗ trợ giá trị 1; gói không ghi thì không giới hạn.
UPDATE plans SET limits = limits || '{"shops": 2, "published_shops": 1}' WHERE key = 'free';

-- Các cửa hàng KHÁC đang xuất bản mà chiếm mất suất của cửa hàng trong ngữ cảnh (theo gói của chủ cửa hàng này).
-- `mine`: người đang thao tác cũng là chủ cửa hàng đó. Khóa theo chủ để hai lần xuất bản song song không cùng lọt.
CREATE FUNCTION other_published_shops() RETURNS TABLE (shop_id uuid, shop_name text, mine boolean)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('publish:' || o.user_id::text))
    FROM (SELECT user_id FROM merchant_members WHERE merchant_id = current_merchant_id() AND role = 'OWNER' ORDER BY user_id) o;
  RETURN QUERY
    SELECT m.id, m.name, bool_or(here.user_id = current_user_id())
    FROM merchant_members here
    JOIN users u ON u.id = here.user_id
    JOIN plans p ON p.key = u.plan_key AND p.limits->>'published_shops' = '1'
    JOIN merchant_members other ON other.user_id = here.user_id AND other.role = 'OWNER' AND other.merchant_id <> here.merchant_id
    JOIN merchants m ON m.id = other.merchant_id AND m.status = 'active'
    JOIN apps a ON a.merchant_id = m.id AND a.published_release_id IS NOT NULL
    WHERE here.merchant_id = current_merchant_id() AND here.role = 'OWNER'
    GROUP BY m.id, m.name;
END $$;

-- Đưa các cửa hàng đó về bản nháp. Chỉ đụng cửa hàng người đang thao tác làm chủ.
CREATE FUNCTION unpublish_other_shops() RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE apps SET published_release_id = NULL
  WHERE merchant_id IN (SELECT shop_id FROM other_published_shops() WHERE mine) $$;

REVOKE ALL ON FUNCTION other_published_shops() FROM PUBLIC;
REVOKE ALL ON FUNCTION unpublish_other_shops() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION other_published_shops(), unpublish_other_shops() TO saas_app;
