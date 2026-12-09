-- 022: thay thế, sửa số hóa đơn đã ghi và nhắc hóa đơn chờ xuất (S85).
-- Hóa đơn điện tử đã gửi cơ quan thuế không xóa được: sai thì xuất hóa đơn thay thế trên phần mềm hóa đơn,
-- rồi ghi số mới vào đây (REPLACED). Gõ nhầm số khi ghi vào hệ thống thì sửa (CORRECTED). Số cũ luôn giữ trong nhật ký.

CREATE TABLE invoice_revisions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id     uuid NOT NULL REFERENCES invoices (id) ON DELETE CASCADE,
  action         text NOT NULL CHECK (action IN ('REPLACED', 'CORRECTED')),
  old_series     text NOT NULL,
  old_no         text NOT NULL,
  old_issued_on  date NOT NULL,
  old_buyer      jsonb,
  reason         text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 300),
  created_by     uuid NOT NULL REFERENCES users (id),
  created_at     timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX invoice_revisions_invoice_idx ON invoice_revisions (invoice_id, created_at);

-- Chỉ thêm dòng (xóa theo hóa đơn khi xóa shop vẫn được).
CREATE FUNCTION invoice_revisions_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM invoices WHERE id = OLD.invoice_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'invoice_revisions is append-only' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER invoice_revisions_no_update BEFORE UPDATE OR DELETE ON invoice_revisions
  FOR EACH ROW EXECUTE FUNCTION invoice_revisions_immutable();

-- Ai xem được hóa đơn (shop của nó, quản trị viên nền tảng) thì xem được nhật ký của nó.
ALTER TABLE invoice_revisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY via_invoice ON invoice_revisions FOR SELECT USING (EXISTS (SELECT 1 FROM invoices i WHERE i.id = invoice_id));
GRANT SELECT ON invoice_revisions TO saas_app;

-- Ghi số mới cho hóa đơn đã ghi số. REPLACED: chụp lại người mua hiện tại, ngày không trước ngày hóa đơn cũ.
CREATE FUNCTION platform_revise_invoice(p_id uuid, p_action text, p_series text, p_no text, p_on date, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE i invoices; b billing_profiles; s text := upper(btrim(p_series)); n text := btrim(p_no);
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'not platform admin' USING ERRCODE = '42501'; END IF;
  IF p_action NOT IN ('REPLACED', 'CORRECTED') THEN RAISE EXCEPTION 'bad action' USING ERRCODE = '22023'; END IF;
  SELECT * INTO i FROM invoices WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invoice not found' USING ERRCODE = 'P0002'; END IF;
  IF i.status <> 'ISSUED' THEN RAISE EXCEPTION 'invoice not issued' USING ERRCODE = 'CR005'; END IF;
  IF s = i.invoice_series AND n = i.invoice_no AND (p_action = 'REPLACED' OR p_on = i.issued_on) THEN
    RAISE EXCEPTION 'same number' USING ERRCODE = 'CR006';
  END IF;
  IF p_action = 'REPLACED' AND p_on < i.issued_on THEN RAISE EXCEPTION 'replacement before original' USING ERRCODE = 'CR007'; END IF;
  INSERT INTO invoice_revisions (invoice_id, action, old_series, old_no, old_issued_on, old_buyer, reason, created_by)
    VALUES (i.id, p_action, i.invoice_series, i.invoice_no, i.issued_on, i.buyer, p_reason, current_user_id());
  IF p_action = 'REPLACED' THEN
    SELECT * INTO b FROM billing_profiles WHERE merchant_id = i.merchant_id;
    UPDATE invoices SET buyer = CASE WHEN b.merchant_id IS NULL THEN NULL
                 ELSE jsonb_build_object('type', b.buyer_type, 'taxCode', b.tax_code, 'name', b.legal_name, 'address', b.address, 'email', b.email) END
      WHERE id = p_id;
  END IF;
  UPDATE invoices SET invoice_series = s, invoice_no = n, issued_on = p_on, issued_by = current_user_id(), issued_at = now() WHERE id = p_id;
END $$;
REVOKE ALL ON FUNCTION platform_revise_invoice(uuid, text, text, text, date, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform_revise_invoice(uuid, text, text, text, date, text) TO saas_app;

-- Trạng thái thư nhắc của nền tảng. Chỉ hàm bên dưới ghi; ứng dụng không đọc trực tiếp.
CREATE TABLE platform_reminders (
  kind          text PRIMARY KEY,
  last_sent_at  timestamptz,
  last_error    text
);
ALTER TABLE platform_reminders ENABLE ROW LEVEL SECURITY;
INSERT INTO platform_reminders (kind) VALUES ('invoices_pending');

-- Nhận lượt nhắc hóa đơn chờ xuất: chỉ khi có hóa đơn chờ quá `p_overdue` và lần gửi trước đã cách `p_every`.
-- Khóa dòng trạng thái nên nhiều tiến trình API chạy cùng lúc chỉ một tiến trình gửi. Không có gì để gửi thì trả rỗng.
CREATE FUNCTION claim_invoice_reminder(p_now timestamptz, p_overdue interval, p_every interval)
  RETURNS TABLE (pending integer, overdue integer, oldest_paid_at timestamptz, emails text[])
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE prev timestamptz; np integer; nov integer; oldest timestamptz; tos text[];
BEGIN
  SELECT last_sent_at INTO prev FROM platform_reminders WHERE kind = 'invoices_pending' FOR UPDATE;
  IF prev IS NOT NULL AND prev > p_now - p_every THEN RETURN; END IF;
  SELECT count(*), count(*) FILTER (WHERE created_at <= p_now - p_overdue), min(paid_at) FILTER (WHERE created_at <= p_now - p_overdue)
    INTO np, nov, oldest FROM invoices WHERE status = 'PENDING';
  IF nov = 0 THEN RETURN; END IF;
  SELECT array_agg(u.email ORDER BY u.email) INTO tos FROM platform_admins a JOIN users u ON u.id = a.user_id;
  IF tos IS NULL THEN RETURN; END IF;
  UPDATE platform_reminders SET last_sent_at = p_now, last_error = NULL WHERE kind = 'invoices_pending';
  RETURN QUERY SELECT np, nov, oldest, tos;
END $$;

-- Gửi lỗi: thử lại sau `p_retry` (không chờ hết chu kỳ), ghi lỗi.
CREATE FUNCTION release_invoice_reminder(p_now timestamptz, p_every interval, p_retry interval, p_error text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  UPDATE platform_reminders SET last_sent_at = p_now - p_every + p_retry, last_error = left(p_error, 300)
  WHERE kind = 'invoices_pending' AND last_sent_at = p_now $$;

REVOKE ALL ON FUNCTION claim_invoice_reminder(timestamptz, interval, interval) FROM PUBLIC;
REVOKE ALL ON FUNCTION release_invoice_reminder(timestamptz, interval, interval, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_invoice_reminder(timestamptz, interval, interval) TO saas_app;
GRANT EXECUTE ON FUNCTION release_invoice_reminder(timestamptz, interval, interval, text) TO saas_app;
