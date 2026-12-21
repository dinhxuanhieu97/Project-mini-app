-- 034: phản ánh và kiến nghị của người dân.
CREATE TABLE feedback_tickets (
  id uuid PRIMARY KEY,
  merchant_id uuid NOT NULL REFERENCES merchants (id) ON DELETE CASCADE,
  code text NOT NULL CHECK (code ~ '^PA-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$'),
  client_ref uuid NOT NULL,
  topic text NOT NULL CHECK (char_length(topic) BETWEEN 1 AND 80),
  content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 2000),
  image_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(image_ids) <= 3 AND array_position(image_ids, NULL) IS NULL),
  customer_name text NOT NULL CHECK (char_length(customer_name) BETWEEN 1 AND 80),
  customer_phone text NOT NULL CHECK (customer_phone ~ '^0[0-9]{9}$'),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'answered', 'rejected')),
  reply text CHECK (char_length(reply) BETWEEN 1 AND 2000),
  replied_at timestamptz,
  replied_by uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, merchant_id),
  UNIQUE (merchant_id, code),
  UNIQUE (merchant_id, client_ref),
  CHECK ((status IN ('answered', 'rejected')) = (reply IS NOT NULL AND replied_at IS NOT NULL))
);
CREATE INDEX feedback_tickets_status_idx ON feedback_tickets (merchant_id, status, id DESC);
CREATE INDEX feedback_tickets_list_idx ON feedback_tickets (merchant_id, id DESC);
CREATE INDEX feedback_tickets_phone_idx ON feedback_tickets (merchant_id, customer_phone, created_at);
CREATE INDEX feedback_tickets_images_idx ON feedback_tickets USING gin (image_ids);

CREATE FUNCTION feedback_topics_valid(topics text[]) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
  SELECT cardinality(topics) BETWEEN 1 AND 20
    AND NOT EXISTS (SELECT 1 FROM unnest(topics) AS t(topic) WHERE topic IS NULL OR char_length(btrim(topic)) NOT BETWEEN 1 AND 80)
$$;

CREATE TABLE feedback_settings (
  merchant_id uuid PRIMARY KEY REFERENCES merchants (id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  topics text[] NOT NULL DEFAULT ARRAY['Góp ý', 'Phản ánh', 'Khác'] CHECK (feedback_topics_valid(topics))
);

ALTER TABLE feedback_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedback_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY merchant_isolation ON feedback_tickets
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());
CREATE POLICY merchant_isolation ON feedback_settings
  USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id());

GRANT SELECT, INSERT ON feedback_tickets TO saas_app;
GRANT UPDATE (status, reply, replied_at, replied_by, updated_at) ON feedback_tickets TO saas_app;
GRANT SELECT, INSERT ON feedback_settings TO saas_app;
GRANT UPDATE (enabled, topics) ON feedback_settings TO saas_app;

ALTER TABLE media ADD COLUMN source text NOT NULL DEFAULT 'shop' CHECK (source IN ('shop', 'feedback'));
ALTER TABLE alert_settings ADD COLUMN on_feedback boolean NOT NULL DEFAULT true;
ALTER TABLE alert_events ADD COLUMN feedback_id uuid;
ALTER TABLE alert_events DROP CONSTRAINT alert_events_type_check;
ALTER TABLE alert_events ADD CONSTRAINT alert_events_type_check CHECK (type IN ('order_new', 'order_paid', 'booking_new', 'booking_reminder', 'feedback_new'));
ALTER TABLE alert_events DROP CONSTRAINT alert_events_target_check;
ALTER TABLE alert_events ADD CONSTRAINT alert_events_target_check CHECK (num_nonnulls(order_id, booking_id, feedback_id) = 1);
ALTER TABLE alert_events ADD CONSTRAINT alert_events_feedback_target_check CHECK ((type = 'feedback_new') = (feedback_id IS NOT NULL));
ALTER TABLE alert_events ADD FOREIGN KEY (feedback_id, merchant_id) REFERENCES feedback_tickets (id, merchant_id) ON DELETE CASCADE;
CREATE UNIQUE INDEX alert_events_feedback_once ON alert_events (merchant_id, feedback_id, type) WHERE feedback_id IS NOT NULL;

-- Như 029, thêm phiếu và cài đặt phản ánh vào quy trình hủy dữ liệu cửa hàng.
CREATE OR REPLACE FUNCTION purge_shop_data(p_merchant uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM merchants WHERE id = p_merchant AND status = 'deleted' AND purged_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'shop is not waiting to be purged' USING ERRCODE = 'P0002'; END IF;

  DELETE FROM alert_events WHERE merchant_id = p_merchant;
  DELETE FROM alert_settings WHERE merchant_id = p_merchant;
  DELETE FROM feedback_tickets WHERE merchant_id = p_merchant;
  DELETE FROM feedback_settings WHERE merchant_id = p_merchant;
  DELETE FROM bank_transactions WHERE merchant_id = p_merchant;
  DELETE FROM order_items WHERE merchant_id = p_merchant;
  DELETE FROM orders WHERE merchant_id = p_merchant;
  DELETE FROM bookings WHERE merchant_id = p_merchant;
  DELETE FROM booking_staff WHERE merchant_id = p_merchant;
  DELETE FROM booking_settings WHERE merchant_id = p_merchant;
  DELETE FROM content_items WHERE merchant_id = p_merchant;
  DELETE FROM shop_profiles WHERE merchant_id = p_merchant;
  DELETE FROM setup_preferences WHERE merchant_id = p_merchant;
  DELETE FROM media WHERE merchant_id = p_merchant;
  DELETE FROM payment_account_history WHERE merchant_id = p_merchant;
  DELETE FROM payment_accounts WHERE merchant_id = p_merchant;
  DELETE FROM apps WHERE merchant_id = p_merchant; -- kéo theo bản nháp và bản phát hành
  DELETE FROM entitlements WHERE merchant_id = p_merchant;
  DELETE FROM plan_reminders WHERE merchant_id = p_merchant;
  DELETE FROM merchant_invites WHERE merchant_id = p_merchant;
  DELETE FROM merchant_members WHERE merchant_id = p_merchant;

  UPDATE merchants SET purged_at = now() WHERE id = p_merchant;
END $$;
