-- 027: gói của tài khoản (S177). Số cửa hàng được làm chủ = limits.shops của gói; gói không ghi thì không giới hạn.
ALTER TABLE users ADD COLUMN plan_key text NOT NULL DEFAULT 'free' REFERENCES plans (key);
