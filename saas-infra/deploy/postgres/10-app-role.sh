#!/bin/sh
# Chạy MỘT lần khi khởi tạo volume Postgres: tạo role ứng dụng (không superuser, không BYPASSRLS) để RLS có hiệu lực.
# Migration (dịch vụ migrate) chạy bằng role quản trị rồi cấp quyền cho role này.
set -eu
: "${APP_DB_PASSWORD:?Thiếu APP_DB_PASSWORD}"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -v pw="$APP_DB_PASSWORD" <<'SQL'
CREATE ROLE saas_app LOGIN PASSWORD :'pw' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
SQL
