#!/usr/bin/env bash
# VPS dùng chung, chạy trong ~/saas-miniapp. Không dùng prev để tự lùi DB/API.
set -euo pipefail
tag=${1:?}
run=${2:?}
[[ $tag =~ ^[0-9a-f]{40}$ && $run =~ ^[0-9]+-[0-9]+$ ]]
exec 9>.deploy.lock
flock -n 9
export IMAGE_TAG=latest
compose() { docker compose -f compose.yml -f compose.shared.yml "$@"; }
apps=(saas-api saas-portal saas-runtime saas-admin saas-web)
trap 'echo "Deploy lỗi. Kiểm tra trạng thái migration và dịch vụ trước khi chạy lại. Không tự lùi ảnh." >&2' ERR

# Kiểm bản đích trước thời gian ngừng phục vụ, kể cả khi ref là commit cũ.
for app in "${apps[@]}"; do
  docker image inspect "$app:$tag" >/dev/null
done
mkdir -p backup
for script in loop backup restore-check; do
  bash -n "incoming/$script.sh"
  install -m 755 "incoming/$script.sh" "backup/$script.sh.new"
  mv "backup/$script.sh.new" "backup/$script.sh"
done
docker compose --project-directory . -f incoming/compose.yml -f incoming/compose.shared.yml config -q
available=$(docker run --rm --network none --entrypoint sh "saas-api:$tag" -ec 'cd /app/dist/src/db/migrations && ls -1 *.sql')
applied=$(compose exec -T db psql -XAt -v ON_ERROR_STOP=1 -U postgres -d saas -c 'SELECT name FROM schema_migrations')
while IFS= read -r migration; do
  grep -Fxq -- "$migration" <<< "$available" || { echo "Bản đích thiếu migration đã áp dụng: $migration" >&2; exit 1; }
done <<< "$applied"

# Không tạo volume rỗng thay cho media đang dùng.
api=$(compose ps -aq saas-api)
volume=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data/media"}}{{.Name}}{{end}}{{end}}' "$api")
test "$volume" = saas-miniapp_media
docker volume inspect "$volume" >/dev/null
compose stop saas-portal saas-admin saas-runtime saas-api
running=$(compose ps --status running -q saas-api migrate)
test -z "$running"

# Không đi qua depends_on của backup (sẽ chạy migrate). So tar với volume
# chỉ đọc và giải mã toàn bộ dump, không chỉ đọc danh mục.
compose run --rm -T --no-deps --entrypoint bash backup -euc '
  umask 077
  cd /backups
  grep -q " /media " /proc/self/mountinfo
  grep -q " /backups " /proc/self/mountinfo
  db="db-deploy-$1.dump"
  media="media-deploy-$1.tar.gz"
  test ! -e "$db" && test ! -e "$media" || exit 1
  trap '\''rm -f "$db.part" "$media.part"'\'' EXIT
  pg_dump -Fc -w -f "$db.part" "$PGDATABASE"
  tar -czf "$media.part" -C /media .
  pg_restore --file=/dev/null "$db.part"
  gzip -t "$media.part"
  tar -dzf "$media.part" -C /media .
  mv "$media.part" "$media"
  mv "$db.part" "$db"
' backup "$run"
echo "Đã kiểm backups/db-deploy-$run.dump và media-deploy-$run.tar.gz"

bash incoming/sync-compose.sh apply "$run"
for app in "${apps[@]}"; do
  id=$(compose ps -aq "$app")
  if [[ -n $id ]]; then
    docker image tag "$(docker inspect -f '{{.Image}}' "$id")" "$app:prev"
  fi
done
for app in "${apps[@]}"; do docker image tag "$app:$tag" "$app:latest"; done

compose run --rm -T --no-deps migrate
start_services() {
  compose up -d --no-deps --no-build --force-recreate --wait --wait-timeout 120 "$@"
}
start_services saas-api
# Lấy URL đã nội suy từ đúng container mới, không in .env.
check_page() {
  local url=$1 pattern=$2 code attempt
  for attempt in {1..5}; do
    if code=$(curl -sS --max-time 10 -o "$body" -w '%{http_code}' "$url") &&
       [[ $code == 200 ]] && grep -Eq "$pattern" "$body"; then return 0; fi
    sleep 5
  done
  echo "Không xác nhận được $url" >&2
  return 1
}
body=$(mktemp)
trap 'rm -f "$body"' EXIT
api_url=$(compose exec -T saas-api printenv PUBLIC_BASE_URL)
portal_url=$(compose exec -T saas-api printenv PORTAL_URL)
check_page "$api_url/health/ready" '"ok":[[:space:]]*true'
start_services saas-portal saas-runtime saas-admin saas-web
compose --profile backup up -d --no-deps --no-build backup

runtime_url=$(compose exec -T saas-portal printenv RUNTIME_URL)
check_page "$portal_url/login" '<input[^>]*name="email"'
check_page "$runtime_url/" '<script[^>]*type="module"[^>]*src="/assets/[^"]+\.js"'
