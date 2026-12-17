#!/bin/sh
# Đặt khóa đăng nhập Google hoặc Facebook trong .env rồi chạy lại saas-api.
# Client secret nhập ẩn: không hiện, không vào lịch sử lệnh.
#   ./set-oauth.sh google      (hoặc: ./set-oauth.sh facebook)
set -eu
cd "$(dirname "$0")"
case "${1:-}" in
  google) ID_KEY=GOOGLE_CLIENT_ID; SECRET_KEY_NAME=GOOGLE_CLIENT_SECRET;;
  facebook) ID_KEY=FACEBOOK_APP_ID; SECRET_KEY_NAME=FACEBOOK_APP_SECRET;;
  *) echo "Cách dùng: $0 google|facebook"; exit 1;;
esac
[ -f .env ] || { echo "Không thấy .env"; exit 1; }
# Thiếu dòng này trong compose.yml thì API không nhận được khóa.
grep -q "$ID_KEY" compose.yml || { echo "compose.yml còn bản cũ: chép compose.yml mới lên trước"; exit 1; }
printf '%s: ' "$ID_KEY"; read -r ID
printf '%s (không hiện khi dán): ' "$SECRET_KEY_NAME"
if [ -t 0 ]; then trap 'stty echo' EXIT INT TERM; stty -echo; read -r SECRET; stty echo; echo; else read -r SECRET; fi
[ -n "$ID" ] && [ -n "$SECRET" ] || { echo "Chưa nhập đủ, .env giữ nguyên"; exit 1; }
case "$ID$SECRET" in *[!A-Za-z0-9._-]*) echo "Khóa có ký tự lạ (dấu cách, dấu nháy?), .env giữ nguyên. Chép lại rồi thử."; exit 1;; esac
if [ "$1" = google ]; then
  case "$ID" in *.apps.googleusercontent.com) ;; *) echo "Client ID phải kết thúc bằng .apps.googleusercontent.com, .env giữ nguyên"; exit 1;; esac
fi
tmp=$(mktemp .env.XXXXXX); chmod 600 "$tmp"
K1="$ID_KEY" V1="$ID" K2="$SECRET_KEY_NAME" V2="$SECRET" awk '
  BEGIN { v[ENVIRON["K1"]]=ENVIRON["V1"]; v[ENVIRON["K2"]]=ENVIRON["V2"] }
  { for (k in v) if (index($0, k "=") == 1) { $0 = k "=" v[k]; seen[k]=1 } print }
  END { for (k in v) if (!seen[k]) print k "=" v[k] }
' .env > "$tmp"
mv "$tmp" .env
unset SECRET
docker compose -f compose.yml -f compose.shared.yml up -d --no-build saas-api
echo "Đã lưu. Mở trang đăng nhập của Portal để thấy nút."
