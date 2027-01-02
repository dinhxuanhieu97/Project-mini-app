#!/usr/bin/env bash
# Chạy bằng bash release.test.sh. Không cần Docker, DB hoặc mạng.
set -euo pipefail
cd "$(dirname "$0")"
src=$PWD
if grep -Eq 'failure\(\)|:prev .*:latest' ../../.github/workflows/deploy.yml; then exit 1; fi
tmp=$(mktemp -d "$PWD/.release-test.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
mkdir incoming bin
cp "$src"/backup/*.sh incoming/
echo 'echo sync >> trace' > incoming/sync-compose.sh
cat > bin/docker <<'MOCK'
#!/usr/bin/env bash
set -eu
case "$*" in
  'run '*) echo 070.sql ;;
  *'SELECT name'*) echo 070.sql; if [[ $FAIL == downgrade ]]; then echo 071.sql; fi ;;
  *'ps -aq'*) echo container ;;
  'inspect '*Mounts*) echo saas-miniapp_media ;;
  'inspect '*) echo previous ;;
  *' stop '*) echo stop >> trace ;;
  *'ps --status running'*) if [[ $FAIL == mixed ]]; then echo api; fi ;;
  *'--no-deps --entrypoint bash backup'*)
    while [[ $1 != bash ]]; do shift; done
    # Chạy chính đoạn sao lưu với thư mục và công cụ giả.
    mkdir -p backups media
    echo sample > media/test
    echo " ../media  ./backups " > mounts
    code=${4//\/backups/.\/backups}
    code=${code//\/media/..\/media}
    code=${code//\/proc\/self\/mountinfo/..\/mounts}
    echo backup >> trace
    PGDATABASE=test bash -euc "$code" backup "$6" ;;
  *'--no-deps migrate') echo migrate >> trace; test "$FAIL" != migrate ;;
  *' up '*saas-api) echo api >> trace; test "$FAIL" != api ;;
  *' up '*saas-portal*) echo portal >> trace ;;
  *'--profile backup up '*) echo daily >> trace ;;
  *' printenv '*) echo "https://${!#}" ;;
  'image tag '*:prev*:*latest) echo rollback >> trace; exit 1 ;;
  'image '*|'volume inspect '*|*' config -q') ;;
  *) echo "Unexpected docker $*" >&2; exit 1 ;;
esac
MOCK
cat > bin/curl <<'MOCK'
#!/usr/bin/env bash
case "${!#}" in
  */health/ready) echo '{"ok":true}' > "$5" ;;
  */login) echo '<input name="email">' > "$5"
    if [[ $FAIL == redirect ]]; then echo 302; exit; fi ;;
  *RUNTIME_URL/) echo '<script type="module" crossorigin src="/assets/index.js">' > "$5"
    if [[ $FAIL == content ]]; then echo error > "$5"; fi ;;
  *) exit 1 ;;
esac
echo 200
MOCK
echo 'touch "$4"' > bin/pg_dump
echo 'test "$FAIL" != dump' > bin/pg_restore
echo 'if [[ $1 == -dzf ]]; then test "$FAIL" != media; exit; fi
exec /usr/bin/tar "$@"' > bin/tar
for cmd in sleep flock; do echo 'exit 0' > "bin/$cmd"; done
chmod +x bin/*
export PATH="$tmp/bin:$PATH"
check() {
  export FAIL=$1
  mkdir "$1"
  cd "$1"
  ln -s ../incoming .

  : > trace
  result=fail
  if bash "$src/release.sh" 0123456789012345678901234567890123456789 1-1 > log 2>&1; then result=ok; fi
  if [[ $result != "$2" || $(paste -sd, trace) != "$3" ]]; then
    cat log trace; echo "FAIL $1"; exit 1
  fi
  echo "PASS $1"
  cd ..
}
check downgrade fail ''
check mixed fail stop
check dump fail stop,backup
check media fail stop,backup
check migrate fail stop,backup,sync,migrate
check api fail stop,backup,sync,migrate,api
all=stop,backup,sync,migrate,api,portal,daily
check redirect fail "$all"
check content fail "$all"
check success ok "$all"
