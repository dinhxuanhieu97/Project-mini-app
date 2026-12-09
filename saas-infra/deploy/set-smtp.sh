#!/bin/sh
# Đặt SMTP nền tảng trong .env rồi chạy lại saas-api. Mật khẩu (SMTP key) nhập ẩn, không hiện, không vào lịch sử lệnh.
#   ./set-smtp.sh <host> <port> <tên đăng nhập> <địa chỉ gửi>
#   Brevo: ./set-smtp.sh smtp-relay.brevo.com 587 <login>@smtp-brevo.com no-reply@<tên miền đã xác thực>
set -eu
cd "$(dirname "$0")"
[ $# -eq 4 ] || { echo "Cách dùng: $0 <host> <port> <tên đăng nhập> <địa chỉ gửi>"; exit 1; }
[ -f .env ] || { echo "Không thấy .env"; exit 1; }
printf 'SMTP key / mật khẩu (không hiện khi gõ): '
if [ -t 0 ]; then stty -echo; read -r PASS; stty echo; echo; else read -r PASS; fi
[ -n "$PASS" ] || { echo "Chưa nhập mật khẩu"; exit 1; }
# Bọc nháy đơn để docker compose không hiểu `$` trong mật khẩu là biến.
case "$PASS" in *"'"*) echo "Mật khẩu có dấu nháy đơn, không ghi được vào .env"; exit 1;; esac
tmp=$(mktemp .env.XXXXXX); chmod 600 "$tmp"
SMTP_HOST="$1" SMTP_PORT="$2" SMTP_USER="$3" SMTP_FROM="$4" SMTP_PASS="$PASS" awk '
  BEGIN { split("HOST PORT USER FROM PASSWORD", k, " "); v["HOST"]=ENVIRON["SMTP_HOST"]; v["PORT"]=ENVIRON["SMTP_PORT"];
          v["USER"]=ENVIRON["SMTP_USER"]; v["FROM"]=ENVIRON["SMTP_FROM"]; v["PASSWORD"]="\047" ENVIRON["SMTP_PASS"] "\047" }
  { for (i in k) if (index($0, "PLATFORM_SMTP_" k[i] "=") == 1) { $0 = "PLATFORM_SMTP_" k[i] "=" v[k[i]]; seen[k[i]]=1 } print }
  END { for (i in k) if (!seen[k[i]]) print "PLATFORM_SMTP_" k[i] "=" v[k[i]] }
' .env > "$tmp"
mv "$tmp" .env
unset PASS
docker compose -f compose.yml -f compose.shared.yml up -d --no-build saas-api
echo "Đã lưu. Gửi thư thử: docker compose exec saas-api node dist/scripts/test-mail.js <email của bạn>"
