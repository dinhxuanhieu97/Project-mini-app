#!/bin/sh
# Diễn tập khôi phục: nạp bản sao lưu vào một DB tạm trên cùng máy chủ, kiểm dữ liệu, rồi xóa DB tạm.
# Không đụng DB đang chạy. Cách dùng: restore-check.sh [đường dẫn .dump]  (bỏ trống = bản mới nhất trong BACKUP_DIR).
set -eu
BACKUP_DIR="${BACKUP_DIR:-/backups}"
DUMP="${1:-$(ls -1 "$BACKUP_DIR"/db-*.dump 2>/dev/null | sort | tail -n 1)}"
[ -n "$DUMP" ] && [ -f "$DUMP" ] || { echo "Không có bản sao lưu để thử" >&2; exit 1; }
if [ -n "${MEDIA_DIR:-}" ]; then
  name=$(basename "$DUMP" .dump)
  archive="$(dirname "$DUMP")/media-${name#db-}.tar.gz"
  [ -f "$archive" ] || { echo "Thiếu bản sao ảnh cùng thời điểm" >&2; exit 1; }
  gzip -t "$archive"
  tar -tzf "$archive" >/dev/null
fi
TMP="restore_check_$(date +%Y%m%d%H%M%S)_$$"
cleanup() { dropdb --if-exists --no-password "$TMP" >/dev/null 2>&1 || true; }
createdb --no-password "$TMP"
trap cleanup EXIT
pg_restore --no-password --exit-on-error --dbname="$TMP" "$DUMP"
q() { psql --no-password -X -A -t -d "$1" -c "$2"; }
# So bản khôi phục với chính DB gốc ở thời điểm dump: số migration, và có đủ các bảng chính.
MIG=$(q "$TMP" "SELECT count(*) || ' migration, mới nhất ' || max(name) FROM schema_migrations")
for t in users merchants apps app_releases credit_ledger invoices; do
  q "$TMP" "SELECT 1 FROM $t LIMIT 1" >/dev/null
done
COUNTS=$(q "$TMP" "SELECT (SELECT count(*) FROM merchants) || ' shop, ' || (SELECT count(*) FROM users) || ' tài khoản, ' || (SELECT count(*) FROM orders) || ' đơn'")
# RLS phải còn bật sau khi khôi phục.
NORLS=$(q "$TMP" "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname IN ('merchants','orders','apps') AND NOT c.relrowsecurity")
[ "$NORLS" = "0" ] || { echo "RLS bị tắt sau khi khôi phục" >&2; exit 1; }
echo "Khôi phục thử OK: $(basename "$DUMP"): $MIG; $COUNTS"
