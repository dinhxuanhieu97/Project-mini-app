# Triển khai thử nghiệm (T3)

Một máy chủ Linux có Docker. Caddy là cổng duy nhất mở ra Internet (80/443), tự lấy chứng chỉ HTTPS. API, Portal, DB không mở cổng ra ngoài.

| Dịch vụ | Ảnh | Việc |
| --- | --- | --- |
| `db` | postgres:16 | Lần đầu tạo role ứng dụng `saas_app` (không BYPASSRLS), xem `postgres/10-app-role.sh` |
| `migrate` | saas-api | Chạy migration bằng role quản trị rồi thoát; `saas-api` và `backup` chỉ chạy khi bước này xong |
| `saas-api` | saas-api | Kiểm cấu hình và role DB lúc khởi động, sai thì dừng |
| `saas-portal` | saas-portal | Kiểm `API_URL`, `PUBLIC_API_URL`, `RUNTIME_URL` lúc khởi động; CSP có nonce mỗi lần tải trang |
| `saas-runtime` | saas-runtime | Mini App bản web (xem trước, thử trên trình duyệt). Trong Zalo thì deploy qua zmp (T4) |
| `caddy` | caddy:2 | HTTPS, ghi X-Forwarded-For (giới hạn theo IP) |
| `backup` | postgres:16 | Hằng ngày lúc `BACKUP_HOUR`: sao lưu DB + ảnh, rồi diễn tập khôi phục vào DB tạm |

## Chuyển từ `infra/` sang `saas-infra/` (07/12/2026, S105)

Mã nguồn đổi chỗ: `infra/` → `saas-infra/`, `apps/api` → `saas-api`, `apps/portal` → `saas-portal`, `apps/runtime` → `saas-apps`, `packages/*` → `saas-shared/*`. Máy chủ nào đang chạy từ `infra/deploy` thì ở lần cập nhật kế tiếp, **trước** `docker compose up`:

1. Chép mã mới lên máy chủ.
2. Chuyển hai thứ chỉ có trên máy chủ sang thư mục mới: `infra/deploy/.env` → `saas-infra/deploy/.env`, `infra/deploy/backups/` → `saas-infra/deploy/backups/`.
3. Chạy trong `saas-infra/deploy`. Tên dự án compose cố định `name: saas-miniapp` trong `compose.yml` nên không đổi; volume DB và ảnh giữ nguyên.

## VPS dùng chung (pilot, S92)

Pilot chạy trên VPS `157.10.200.117` cùng PNTicket và các site khác. Cổng 80/443 do **Caddy dùng chung `~/edge`** giữ (không thuộc dự án nào, mỗi site một file `conf/sites/*.caddy`). SaaS không chạy Caddy riêng và không vào mạng của PNTicket.

- Trên máy chủ: `~/saas-miniapp` chứa `compose.yml`, `compose.shared.yml`, `.env` (có `SHARED_PROXY_NETWORK=edge`).
- Site SaaS trên edge: `~/edge/conf/sites/saas-miniapp.caddy`, bản chuẩn là [`edge-site.caddy`](edge-site.caddy). Sửa ở repo rồi chép lên, `docker compose exec caddy caddy validate --config /etc/caddy/Caddyfile`, rồi `caddy reload`. Chỉ sửa file của SaaS.
- Máy chủ RAM nhỏ: build ảnh ở máy local rồi chép lên:
  ```sh
  docker buildx build --platform linux/amd64 --load -f saas-infra/docker/api.Dockerfile -t saas-api:<ngày> .     # tương tự portal
  docker buildx build --platform linux/amd64 --load -f saas-infra/docker/runtime.Dockerfile --build-arg VITE_API_URL=https://<API_DOMAIN> -t saas-runtime:<ngày> .
  docker save saas-api:<ngày> saas-portal:<ngày> saas-runtime:<ngày> | gzip -1 | ssh deploy@<vps> 'gunzip | docker load'
  ```
  Trên máy chủ: gắn tag `prev` cho ảnh `latest` cũ, gắn `latest` cho ảnh mới, rồi `docker compose -f compose.yml -f compose.shared.yml up -d --no-build`.
- Hoàn tác: gắn lại `latest` cho ảnh `prev` rồi `up -d --no-build` (migration đã chạy thì không lùi được, xem mục Khôi phục).
- Chuyển sang VPS riêng: chỉ dùng `compose.yml` (có Caddy riêng mở 80/443), trỏ DNS sang máy mới, gỡ file site SaaS khỏi `~/edge`.

## SMTP nền tảng (Brevo)

1. Brevo → Senders, domains → thêm tên miền gửi, chọn **Manual**, thêm các bản ghi DNS Brevo đưa (mã `brevo-code`, 2 CNAME DKIM). Tên miền đã có DMARC thì giữ bản ghi cũ, không thêm bản thứ hai.
2. Brevo → SMTP & API → **Generate SMTP key** (chủ dự án tự tạo, không gửi qua chat).
3. Trên máy chủ, trong `~/saas-miniapp`: `./set-smtp.sh smtp-relay.brevo.com 587 <SMTP login> no-reply@<tên miền>`, dán SMTP key khi được hỏi (không hiện). Script ghi `.env` (quyền 600) và chạy lại `saas-api`.
4. Thử: `docker compose -f compose.yml -f compose.shared.yml exec saas-api node dist/scripts/test-mail.js <email của bạn>`.

## Lần đầu

1. Trỏ DNS ba tên miền (Portal, API, runtime) về máy chủ.
2. Trong `saas-infra/deploy`: `cp env.example .env`, điền giá trị (khóa sinh bằng `openssl rand -base64 48`). Không commit `.env`.
3. `docker compose up -d --build`
4. Kiểm: `docker compose ps` (saas-api, saas-portal healthy; migrate exited 0), `curl https://<API_DOMAIN>/health/ready`.
5. Đăng ký tài khoản quản trị trên Portal, rồi cấp quyền quản trị nền tảng:
   `docker compose exec saas-api node dist/scripts/platform-admin.js <email>`

## Cập nhật phiên bản

`docker compose up -d --build`: dựng lại ảnh, `migrate` chạy migration mới trước, rồi `saas-api` khởi động lại. Migration lỗi thì `saas-api` giữ nguyên không khởi động bản mới; xem `docker compose logs migrate`.

## Sao lưu

- Bản sao nằm ở `saas-infra/deploy/backups/` trên máy chủ: `db-<thời điểm>.dump` (pg_dump custom), `media-<thời điểm>.tar.gz`, giữ `BACKUP_KEEP_DAYS` ngày.
- `backups/last-status`: `OK …` hoặc `FAIL …` của lần gần nhất, gồm kết quả diễn tập khôi phục (số migration, số shop, tài khoản, đơn; RLS còn bật).
- Sao lưu ngay: `docker compose exec backup /backup/backup.sh`; diễn tập: `docker compose exec backup /backup/restore-check.sh`.
- **Phải chép thư mục `backups/` ra nơi khác** (máy khác hoặc kho lưu trữ tại VN). Máy chủ hỏng thì bản sao nằm cùng máy cũng mất (S90).

## Khôi phục thật (mất dữ liệu)

```sh
docker compose stop saas-api saas-portal backup
docker compose exec -T db dropdb -U postgres saas
docker compose exec -T db createdb -U postgres saas
docker compose exec -T db pg_restore -U postgres --exit-on-error -d saas < backups/db-<thời điểm>.dump
# Ảnh tải lên:
docker compose run --rm -v "$PWD/backups:/b:ro" --entrypoint sh saas-api -c 'rm -rf /data/media/* && tar -xzf /b/media-<thời điểm>.tar.gz -C /data/media'
docker compose up -d
```

Role `saas_app` nằm ở cấp máy chủ Postgres nên vẫn còn; khôi phục sang máy chủ mới thì chạy `docker compose up -d db` trên volume trống trước (tạo role), rồi mới `pg_restore`.

## Thử trên máy local

Thêm vào `.env`: `CADDY_GLOBAL_OPTIONS=local_certs`, `HTTP_PORT=8080`, `HTTPS_PORT=8443`, tên miền đuôi `.test`, rồi gọi bằng `curl -k --resolve portal.saas.test:8443:127.0.0.1 https://portal.saas.test:8443/login`.
