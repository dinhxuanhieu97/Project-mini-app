-- Hai tính năng bán riêng, giữ nguyên các cài đặt khác của gói.
UPDATE plans SET features = features || '{"members":false,"wallet_gateways":false}'::jsonb;

ALTER TABLE feature_grants DROP CONSTRAINT feature_grants_feature_check,
  ADD CONSTRAINT feature_grants_feature_check CHECK (feature IN
    ('bookings','vouchers','feedback','dossiers','stock','product_csv','customers_export','members','wallet_gateways'));
