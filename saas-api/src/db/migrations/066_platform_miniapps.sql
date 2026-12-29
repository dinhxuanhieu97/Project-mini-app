-- BR-A13. Không có policy cho Portal, kể cả chủ cửa hàng.
CREATE TABLE platform_miniapps (
  merchant_id uuid PRIMARY KEY REFERENCES merchants(id) ON DELETE CASCADE,
  status text CHECK (status IN ('need_help','helping','ok')),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
  assignee_id uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  marked_at timestamptz,
  marked_version integer CHECK (marked_version > 0),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  notified_version integer NOT NULL DEFAULT 0 CHECK (notified_version >= 0),
  sent_at timestamptz,
  retry_at timestamptz,
  claim_id uuid,
  CHECK ((status IS NULL) = (marked_at IS NULL) AND (status IS NULL) = (marked_version IS NULL)),
  CHECK (assignee_id IS NULL OR status IS NOT DISTINCT FROM 'helping')
);
ALTER TABLE platform_miniapps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON platform_miniapps FROM PUBLIC, saas_app;

-- Không đặt sent_at: lần xuất bản đầu tiên sau nâng cấp được báo ngay.
INSERT INTO platform_miniapps(merchant_id,notified_version)
SELECT a.merchant_id,max(r.version) FROM apps a JOIN app_releases r ON r.app_id=a.id
WHERE a.kind='miniapp' GROUP BY a.merchant_id;

-- Bản mới nhất quyết định Mới và thư. Bản đang chạy (có thể đã quay lui) quyết định menu.
-- Dùng số bản vì created_at là giờ bắt đầu transaction, có thể trước lúc đánh dấu.
CREATE VIEW platform_miniapp_publications AS
SELECT m.id,m.name,r.created_at AS published_at,r.version AS latest,
       CASE WHEN s.status IS NULL OR (s.status='ok' AND r.version>s.marked_version)
            THEN 'new' ELSE s.status END AS status,
       r.version || ':' || coalesce(s.revision,0) AS version,s.assignee_id
FROM merchants m JOIN apps a ON a.merchant_id=m.id AND a.kind='miniapp'
CROSS JOIN LATERAL (
  SELECT version,created_at FROM app_releases WHERE app_id=a.id ORDER BY version DESC LIMIT 1
) r
LEFT JOIN platform_miniapps s ON s.merchant_id=m.id
WHERE m.status<>'deleted';
REVOKE ALL ON platform_miniapp_publications FROM PUBLIC, saas_app;

CREATE FUNCTION platform_miniapp_list(p_q text)
RETURNS TABLE(id uuid,name text,"publishedAt" timestamptz,status text,assignee text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT platform_can('customers.read') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  RETURN QUERY SELECT p.id,p.name,p.published_at,p.status,u.name
    FROM platform_miniapp_publications p LEFT JOIN users u ON u.id=p.assignee_id
    WHERE p_q='' OR strpos(fold_vi(p.name),fold_vi(p_q))>0;
END $$;

-- Chỉ tính cho trang đang xem. SHOWN (content.service), sampleLeft (setup.service),
-- shownNav và chatInNavCenter của bản công khai. Không trả cấu hình, nội dung hoặc khóa.
CREATE FUNCTION platform_miniapp_detail(p_shop uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  IF NOT platform_can('customers.read') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  SELECT jsonb_build_object(
    'id',p.id,'name',p.name,'publishedAt',p.published_at,'status',p.status,'assignee',u.name,
    'version',p.version,'note',coalesce(s.note,''),'phone',profile.phone,
    'owner',(SELECT jsonb_build_object('name',o.name,'email',o.email)
             FROM merchant_members mm JOIN users o ON o.id=mm.user_id
             WHERE mm.merchant_id=m.id AND mm.role='OWNER' ORDER BY mm.created_at,o.id LIMIT 1),
    'checks',jsonb_build_object(
      'phone',profile.phone IS NOT NULL,
      'address',EXISTS (SELECT FROM content_items i WHERE i.merchant_id=m.id AND i.kind='branch'
                       AND i.visible AND btrim(i.data->>'address')<>''),
      'items',EXISTS (SELECT FROM content_items i WHERE i.merchant_id=m.id AND i.kind IN ('product','service')
                     AND i.visible AND NOT EXISTS (
                       SELECT FROM content_items parent LEFT JOIN content_items g ON g.id=parent.parent_id
                       WHERE parent.id=i.parent_id AND (NOT parent.visible OR g.visible IS FALSE))),
      'sample',a.template_id IS NULL OR NOT EXISTS (
        SELECT FROM content_items i WHERE i.merchant_id=m.id AND i.staged IS DISTINCT FROM 'remove'
          AND i.created_at=m.created_at AND i.updated_at=i.created_at),
      'tabs',coalesce(nav.n BETWEEN 1 AND 4 AND NOT (nav.n=4 AND profile.oa
         AND coalesce(r.config#>>'{features,miniChat}','false')='true'
         AND coalesce(r.config#>>'{navigation,style,shape}','') IN ('raised','notch')),false),
      'price',profile.contact_only OR EXISTS (
        SELECT FROM zalo_apps z WHERE z.merchant_id=m.id AND btrim(z.checkout_key_enc)<>''),
      'oa',profile.oa))
  INTO result
  FROM platform_miniapp_publications p JOIN merchants m ON m.id=p.id
  JOIN apps a ON a.merchant_id=p.id AND a.kind='miniapp'
  LEFT JOIN app_releases r ON r.id=a.published_release_id
  LEFT JOIN platform_miniapps s ON s.merchant_id=p.id
  LEFT JOIN users u ON u.id=s.assignee_id
  LEFT JOIN shop_profiles sp ON sp.merchant_id=p.id
  CROSS JOIN LATERAL (SELECT nullif(btrim(sp.data->>'phone'),'') AS phone,
    coalesce(sp.data->>'zaloOaId','')<>'' AS oa, coalesce(sp.data->'contactOnly'='true'::jsonb,false) AS contact_only) profile
  CROSS JOIN LATERAL (SELECT count(*) AS n FROM jsonb_array_elements(r.config#>'{navigation,items}') item
    WHERE NOT profile.contact_only OR item->>'page'<>'cart') nav
  WHERE p.id=p_shop;
  RETURN result;
END $$;

CREATE FUNCTION platform_miniapp_support(p_shop uuid,p_version text,p_status text,p_note text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE prev platform_miniapp_publications; actor uuid := current_user_id(); assigned uuid;
BEGIN
  IF NOT platform_can('customers.support') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  -- Khóa cả khi chưa có dòng hỗ trợ, đọc lại mốc sau khi chờ người trước.
  PERFORM 1 FROM merchants WHERE id=p_shop AND status<>'deleted' FOR UPDATE;
  SELECT * INTO STRICT prev FROM platform_miniapp_publications WHERE id=p_shop;
  IF prev.version IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'stale' USING ERRCODE='PA009'; END IF;
  IF p_status='helping' THEN assigned := actor; END IF;
  INSERT INTO platform_miniapps(merchant_id,status,note,assignee_id,updated_by,marked_at,marked_version,revision)
    VALUES (p_shop,p_status,p_note,assigned,actor,clock_timestamp(),prev.latest,1)
  ON CONFLICT(merchant_id) DO UPDATE SET status=p_status,note=p_note,assignee_id=assigned,
    updated_by=actor,marked_at=excluded.marked_at,marked_version=prev.latest,revision=platform_miniapps.revision+1;
  PERFORM platform_log('miniapp.support','shop',p_shop,prev.name,p_shop,
    jsonb_build_object('status',prev.status,'assignee',prev.assignee_id),
    jsonb_build_object('status',p_status,'assignee',assigned),'Cập nhật hỗ trợ Mini App');
END $$;

-- Tác vụ nền không chạy trong phiên người dùng. Giữ từng thư 5 phút, lâu hơn hạn SMTP.
-- Không giữ giao dịch khi gửi. Hai tiến trình cùng thấy một bản thì chỉ một nhận được claim_id.
CREATE FUNCTION platform_claim_miniapp_mail(p_now timestamptz)
RETURNS TABLE(shop_id uuid,release_version integer,claim uuid,emails text[])
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF current_user_id() IS NOT NULL OR current_merchant_id() IS NOT NULL THEN
    RAISE EXCEPTION 'denied' USING ERRCODE='42501';
  END IF;
  emails := ARRAY(SELECT u.email FROM platform_admins a JOIN users u ON u.id=a.user_id
                  WHERE a.role IN ('SUPER','ADMIN') AND u.disabled_at IS NULL
                    AND (u.locked_until IS NULL OR u.locked_until<=now()) ORDER BY u.email);
  IF cardinality(emails)=0 THEN RETURN; END IF;
  SELECT p.id,p.latest INTO shop_id,release_version FROM platform_miniapp_publications p
    LEFT JOIN platform_miniapps s ON s.merchant_id=p.id
    WHERE p.latest>coalesce(s.notified_version,0)
      AND (s.sent_at IS NULL OR s.sent_at<=p_now-interval '24 hours')
      AND (s.retry_at IS NULL OR s.retry_at<=p_now)
    ORDER BY p.published_at,p.id LIMIT 1;
  IF NOT FOUND THEN RETURN; END IF;
  claim := gen_random_uuid();
  INSERT INTO platform_miniapps AS s(merchant_id,claim_id,retry_at)
    VALUES(shop_id,claim,p_now+interval '5 minutes')
  ON CONFLICT(merchant_id) DO UPDATE SET claim_id=excluded.claim_id,retry_at=excluded.retry_at
    WHERE s.notified_version<release_version AND (s.sent_at IS NULL OR s.sent_at<=p_now-interval '24 hours')
      AND (s.retry_at IS NULL OR s.retry_at<=p_now);
  IF FOUND THEN RETURN NEXT; END IF;
END $$;

CREATE FUNCTION platform_finish_miniapp_mail(p_shop uuid,p_claim uuid,p_version integer,p_now timestamptz,p_sent boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF current_user_id() IS NOT NULL OR current_merchant_id() IS NOT NULL THEN
    RAISE EXCEPTION 'denied' USING ERRCODE='42501';
  END IF;
  UPDATE platform_miniapps SET claim_id=NULL,
    notified_version=CASE WHEN p_sent THEN p_version ELSE notified_version END,
    sent_at=CASE WHEN p_sent THEN p_now ELSE sent_at END,
    retry_at=CASE WHEN NOT p_sent THEN p_now+interval '5 minutes' END
  WHERE merchant_id=p_shop AND claim_id=p_claim;
END $$;

REVOKE ALL ON FUNCTION platform_miniapp_list(text),platform_miniapp_detail(uuid),
  platform_miniapp_support(uuid,text,text,text),platform_claim_miniapp_mail(timestamptz),
  platform_finish_miniapp_mail(uuid,uuid,integer,timestamptz,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_miniapp_list(text),platform_miniapp_detail(uuid),
  platform_miniapp_support(uuid,text,text,text),platform_claim_miniapp_mail(timestamptz),
  platform_finish_miniapp_mail(uuid,uuid,integer,timestamptz,boolean) TO saas_app;

-- 061, thêm quyền ghi nhật ký hỗ trợ.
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

-- 061, dọn cả hỗ trợ và mốc thư.
CREATE OR REPLACE FUNCTION purge_shop_data(p_merchant uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM merchants WHERE id = p_merchant AND status = 'deleted' AND purged_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'shop is not waiting to be purged' USING ERRCODE = 'P0002'; END IF;

  DELETE FROM platform_miniapps WHERE merchant_id = p_merchant;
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

-- 065, chỉ thêm ba khóa ngoại đã kiểm tra. Không mở xóa cửa hàng đã xuất bản.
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
