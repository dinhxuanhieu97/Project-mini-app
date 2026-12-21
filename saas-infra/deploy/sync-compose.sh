#!/usr/bin/env bash
# Chạy TRÊN MÁY CHỦ, trong ~/saas-miniapp (workflow Deploy gọi). Đưa compose mới trong `incoming/` vào dùng.
#   bash incoming/sync-compose.sh apply <mã-lượt-chạy>     kiểm, sao lưu bản cũ sang compose-prev/, rồi thay
#   bash incoming/sync-compose.sh restore <mã-lượt-chạy>   trả bản cũ, chỉ khi chính lượt đó đã thay
# Không in nội dung file ra log: repo công khai, bản trên máy chủ có thể được sửa tay.
set -euo pipefail

action=${1:?thiếu apply hoặc restore}
run=${2:?thiếu mã lượt chạy}
files=(compose.yml compose.shared.yml)

case "$action" in
  apply)
    # Kiểm cả cặp file mới với .env đang dùng; lỗi thì dừng, chưa đổi gì.
    docker compose --project-directory . -f incoming/compose.yml -f incoming/compose.shared.yml config -q
    rm -rf compose-prev
    mkdir -m 700 compose-prev
    cp -p "${files[@]}" compose-prev/
    echo "$run" > compose-prev/run
    for f in "${files[@]}"; do
      if cmp -s "incoming/$f" "$f"; then
        echo "$f: không đổi"
      else
        cp "incoming/$f" "$f"
        echo "$f: đã cập nhật (bản cũ ở compose-prev/)"
      fi
    done
    ;;
  restore)
    if [ "$(cat compose-prev/run 2>/dev/null || true)" = "$run" ]; then
      (cd compose-prev && cp -p "${files[@]}" ..)
      echo "Đã trả compose về bản trước lượt này"
    else
      echo "Lượt này chưa thay compose, giữ nguyên"
    fi
    ;;
  *)
    echo "lệnh lạ: $action" >&2
    exit 2
    ;;
esac
