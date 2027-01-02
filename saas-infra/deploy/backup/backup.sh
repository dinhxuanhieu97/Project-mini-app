#!/bin/sh
# Sao lưu một lần: DB (pg_dump định dạng custom) và thư mục ảnh tải lên, rồi xóa bản cũ quá BACKUP_KEEP_DAYS ngày.
# Biến: PGHOST PGUSER PGPASSWORD PGDATABASE (quyền quản trị), BACKUP_DIR (mặc định /backups), MEDIA_DIR (bỏ trống = không chép ảnh).
set -eu
BACKUP_DIR="${BACKUP_DIR:-/backups}"
KEEP="${BACKUP_KEEP_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"
DUMP="$BACKUP_DIR/db-$STAMP.dump"
pg_dump --format=custom --no-password --file="$DUMP.part" "$PGDATABASE"
mv "$DUMP.part" "$DUMP"
if [ -n "${MEDIA_DIR:-}" ]; then
  [ -d "$MEDIA_DIR" ] || { echo "Thiếu thư mục ảnh" >&2; exit 1; }
  tar -czf "$BACKUP_DIR/media-$STAMP.tar.gz.part" -C "$MEDIA_DIR" .
  mv "$BACKUP_DIR/media-$STAMP.tar.gz.part" "$BACKUP_DIR/media-$STAMP.tar.gz"
fi
find "$BACKUP_DIR" -maxdepth 1 \( -name 'db-*.dump' -o -name 'media-*.tar.gz' \) -mtime +"$KEEP" -delete
echo "$DUMP"
