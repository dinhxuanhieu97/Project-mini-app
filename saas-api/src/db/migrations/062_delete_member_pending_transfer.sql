-- S555: không xóa member khi còn tiền họ chuyển đang chờ xem lại. Còn lại giữ nguyên bản 061.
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
