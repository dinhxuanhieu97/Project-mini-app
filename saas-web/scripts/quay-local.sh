#!/bin/bash
# macOS/Homebrew. Mỗi lần quay dùng một cụm PostgreSQL mới, không đổi role/DB trên máy đang dùng.
set -euo pipefail
cd "$(dirname "$0")/../.."
export PATH="$HOME/.nvm/versions/node/v24.14.0/bin:/opt/homebrew/opt/postgresql@16/bin:/opt/homebrew/bin:$PATH"
export NEXT_TELEMETRY_DISABLED=1 NODE_ENV=development
export PORTAL_URL=http://localhost:3562 API_URL=http://localhost:4562
unset DATABASE_ADMIN_URL PGHOST PGPORT PGSERVICE PGPASSWORD PGOPTIONS
# Thiếu LC_ALL thì PostgreSQL trên macOS dừng ngay lúc khởi động ("became multithreaded").
export LC_ALL=en_US.UTF-8
umask 077
run=$(mktemp -d /private/tmp/saas-video.XXXXXX)
echo "Thư mục DB, ảnh thử và nhật ký riêng: $run"

stop_servers() {
  if [[ -n ${portal_pid:-} ]]; then kill "$portal_pid" 2>/dev/null || true; fi
  if [[ -n ${api_pid:-} ]]; then kill "$api_pid" 2>/dev/null || true; fi
  if [[ -f "$run/db/postmaster.pid" ]]; then pg_ctl -D "$run/db" stop -m fast; fi
}
trap stop_servers EXIT
trap 'exit 130' INT TERM

# Dừng nếu cổng bận, tránh dùng nhầm dịch vụ đang chạy.
for port in 5562 4562 3562; do
  if /usr/sbin/lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null; then
    echo "Cổng $port đang có tiến trình khác sử dụng." >&2
    exit 1
  fi
done

admin_pw=$(openssl rand -hex 24)
app_pw=$(openssl rand -hex 24)
printf '%s\n' "$admin_pw" | initdb -D "$run/db" -U postgres --locale=C -E UTF8 \
  --auth-local=trust --auth-host=scram-sha-256 --pwfile=/dev/stdin
pg_ctl -D "$run/db" -l "$run/postgres.log" -o "-k $run -h 127.0.0.1 -p 5562" -w start
createdb -h "$run" -p 5562 -U postgres saas_video_dev
psql -X -v ON_ERROR_STOP=1 -h "$run" -p 5562 -U postgres -d saas_video_dev <<SQL
CREATE ROLE saas_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD '$app_pw';
SQL
export DATABASE_URL="postgres://saas_app:$app_pw@127.0.0.1:5562/saas_video_dev"
(cd saas-api && DATABASE_ADMIN_URL="postgres://postgres:$admin_pw@127.0.0.1:5562/saas_video_dev" \
  node -r ts-node/register src/db/migrate-cli.ts)
unset admin_pw app_pw

wait_for_server() {
  for ((i=0; i<90; i++)); do
    if ! kill -0 "$1" 2>/dev/null; then break; fi
    if curl --noproxy '*' -fs --max-time 5 "$2" >/dev/null; then return 0; fi
    sleep 1
  done
  echo "Chưa mở được $2. Xem $run/$3.log" >&2
  return 1
}
(
  cd saas-api
  export PORT=4562 PUBLIC_BASE_URL="$API_URL" MEDIA_DIR="$run/media" MAIL_LOG=1
  export ZALOPAY_ENV=off MOMO_ENV=off ZALO_CHECKOUT_ENV=off ALERT_INTERVAL_MS=0 PAYMENT_CHECK_INTERVAL_MS=0
  exec node -r ts-node/register src/main.ts
) >"$run/api.log" 2>&1 &
api_pid=$!
wait_for_server "$api_pid" "$API_URL/v1/public/templates/fnb" api

(
  cd saas-portal
  unset DATABASE_URL
  export PORTAL_LOCALES=vi,en,zh-CN PUBLIC_API_URL="$API_URL" RUNTIME_URL=http://localhost:5173
  exec node node_modules/next/dist/bin/next dev -H localhost -p 3562
) >"$run/portal.log" 2>&1 &
portal_pid=$!
wait_for_server "$portal_pid" "$PORTAL_URL/login" portal
umask 022
# Mặc định quay video tiếng Việt; `VIDEO_LOCALES=en,zh-CN` để quay tiếng khác; `quay-local.sh chup-portal` chụp màn Đơn hàng, Thanh toán.
VIDEO_DB_SOCKET="$run" node "saas-web/scripts/${1:-quay-video}.mjs"
