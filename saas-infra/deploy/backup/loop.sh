#!/bin/sh
# Chạy trong dịch vụ backup: mỗi ngày lúc BACKUP_HOUR (giờ Việt Nam) sao lưu rồi diễn tập khôi phục.
# Kết quả lần gần nhất ghi vào $BACKUP_DIR/last-status (OK/FAIL + thời điểm), để giám sát đọc.
set -u
BACKUP_DIR="${BACKUP_DIR:-/backups}"
HOUR="${BACKUP_HOUR:-2}"
run() {
  if out=$(/backup/backup.sh 2>&1) && check=$(/backup/restore-check.sh "$out" 2>&1); then
    echo "OK $(date -Iseconds) $check" | tee "$BACKUP_DIR/last-status"
  else
    echo "FAIL $(date -Iseconds) ${out:-} ${check:-}" | tee "$BACKUP_DIR/last-status" >&2
  fi
}
[ "${BACKUP_ON_START:-0}" = "1" ] && run
while true; do
  now=$(date +%s)
  next=$(date -d "$(date +%Y-%m-%d) $HOUR:00:00" +%s)
  [ "$next" -le "$now" ] && next=$((next + 86400))
  sleep $((next - now))
  run
done
