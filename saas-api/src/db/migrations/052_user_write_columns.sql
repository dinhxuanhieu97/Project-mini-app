-- S510. Các cột quản trị và cột bổ sung về sau mặc định không ghi được.
REVOKE UPDATE, INSERT ON users FROM saas_app;
GRANT INSERT (id,email,name,password_hash,locale,email_verified_at) ON users TO saas_app;
GRANT UPDATE (password_hash,failed_logins,locked_until,email_verified_at,locale,
              totp_secret_enc,totp_pending_enc,totp_enabled_at,totp_last_step) ON users TO saas_app;
