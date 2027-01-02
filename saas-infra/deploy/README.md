# Triển khai thử nghiệm (T3)

Một máy chủ Linux có Docker. Caddy là cổng duy nhất mở ra Internet (80/443), tự lấy chứng chỉ HTTPS. API, Portal, Admin, DB không mở cổng ra ngoài.

| Dịch vụ | Ảnh | Việc |
| --- | --- | --- |
| `db` | postgres:16 | Lần đầu tạo role ứng dụng `saas_app` (không BYPASSRLS), xem `postgres/10-app-role.sh` |
| `migrate` | saas-api | Chạy migration bằng role quản trị rồi thoát; `saas-api` và `backup` chỉ chạy khi bước này xong |
| `saas-api` | saas-api | Kiểm cấu hình và role DB lúc khởi động, sai thì dừng |
| `saas-portal` | saas-portal | Kiểm `API_URL`, `PUBLIC_API_URL`, `RUNTIME_URL` lúc khởi động; CSP có nonce mỗi lần tải trang |
| `saas-admin` | saas-admin | Quản trị nền tảng trên cổng nội bộ 3400. BFF dùng API_URL và liên kết Cài đặt dùng PORTAL_URL |
| `saas-runtime` | saas-runtime | Mini App bản web (xem trước, thử trên trình duyệt). Trong Zalo thì deploy qua zmp (T4). nginx gọi nội bộ `saas-api:4100` để chèn thẻ xem trước link cửa hàng; API không trả lời thì trang vẫn mở với thẻ mặc định |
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
- Dùng quy trình Deploy bên dưới. Lên lịch bảo trì vì cần dừng ghi để sao lưu đồng bộ. Không đổi riêng tag API hoặc khởi động đồng thời hai bản.
- Chuyển sang VPS riêng: chỉ dùng `compose.yml` (có Caddy riêng mở 80/443), trỏ DNS sang máy mới, gỡ file site SaaS khỏi `~/edge`.

## Triển khai qua GitHub Actions (tuỳ chọn, thay cho build/chép ảnh tay)

Workflow `.github/workflows/deploy.yml` dựng 5 ảnh theo cùng SHA, chép Compose, script sao lưu và `release.sh`. Cần Bash, flock, Compose v2 hỗ trợ --wait, DB đang chạy và volume saas-miniapp_media hiện hữu. Kiểm dung lượng đủ cho ảnh Docker và bản sao dữ liệu trước khi chạy. Không dùng quy trình này cho lần cài đầu.

1. Kiểm file Compose, volume và danh sách migration đã áp dụng. Không hạ xuống bản thiếu migration hay khóa Thành viên.
2. Dừng các dịch vụ ghi. Kiểm bản dump và so sánh bản nén ảnh với volume. Tên cặp bản sao là `db-deploy-<run>-<attempt>.dump` và `media-deploy-<run>-<attempt>.tar.gz`.
3. Đồng bộ Compose bằng sync-compose.sh (giữ bản trước trong compose-prev/), chạy migration, kiểm API mới trước khi mở Portal, Mini App, Admin và Web. Bật sao lưu định kỳ. Kiểm lại Portal, Mini App và các tên miền được cấu hình. Không chép .env hay cấu hình edge.
4. Nếu lỗi sau khi dừng dịch vụ, có thể gián đoạn cho tới khi sửa. Xem log, kiểm DB và phiên bản từng dịch vụ, sửa tiến rồi chạy lại bằng lượt mới. Không tự động lùi về prev. Không khôi phục DB đang chạy bằng bản cũ. Xem mục khôi phục bên dưới.

**Chỉ chạy bằng tay** (`workflow_dispatch` trên tab Actions, không tự chạy khi push/merge), và job `deploy` gắn với GitHub Environment `production` có "Required reviewers" — phải bấm Approve mới chạy tới bước SSH.

**Cấu hình một lần (chủ dự án tự làm, không làm hộ được vì cần quyền SSH/VPS thật):**
1. Trên VPS: tạo (hoặc dùng) user SSH riêng cho CI, thuộc nhóm `docker`, có quyền vào `~/saas-miniapp`. Hạn chế dùng `root`.
2. Máy local: `ssh-keygen -t ed25519 -f deploy_ci -N ""`, thêm `deploy_ci.pub` vào `~/.ssh/authorized_keys` của user đó trên VPS.
3. Lấy khóa máy chủ để ghim: `ssh-keyscan -p <port> 157.10.200.117`, đối chiếu với `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` chạy trên VPS. Thiếu bước này workflow dừng trước khi kết nối.
4. GitHub repo → **Settings → Environments** → tạo `production`, bật "Required reviewers" = chính chủ dự án.
5. **Settings → Secrets and variables → Actions**:
   - Secrets: `DEPLOY_SSH_HOST` (`157.10.200.117`), `DEPLOY_SSH_USER`, `DEPLOY_SSH_KEY` (nội dung private key `deploy_ci`), `DEPLOY_SSH_KNOWN_HOSTS` (kết quả bước 3, bắt buộc), tuỳ chọn `DEPLOY_SSH_PORT`.
   - Variables: `API_DOMAIN` (tên miền API thật, dùng cho health check và build runtime).

**Chạy:** tab Actions → Deploy (production) → Run workflow → chọn nhánh → Approve khi được hỏi.


## Bật Admin lần đầu

1. Kiểm RAM trống trên VPS dùng chung trước khi chạy thêm dịch vụ giới hạn 384 MiB. Đặt `ADMIN_URL=https://direction-dashboard.dienmaykimbien.com.vn` trong .env, không thêm đường dẫn. API dùng biến này trong thư nhắc hóa đơn. Khi thử Caddy riêng ở local, đổi sang URL HTTPS thử nghiệm.
2. Triển khai cùng phiên bản API, Admin và Portal. Kiểm tra dịch vụ healthy. Chủ dự án chép cấu hình site SaaS từ `edge-site.caddy` và kiểm tra Caddy theo mục VPS dùng chung. Mở `/login`, kiểm tra `X-Robots-Tag`, đăng nhập và kiểm tra hai trang tiền. Sau đó đặt biến GitHub `ADMIN_URL` cùng giá trị để kiểm tra tự động từ lần kế tiếp.
3. Tài khoản quản trị cũ nhận SUPER. Công tắc bắt buộc 2 lớp mặc định tắt. Nên bật 2 lớp cho chính mình ở Cài đặt trên Portal trước khi bật yêu cầu cho cả đội tại Đội ngũ.
4. Quay lui ảnh sau migration 050 không lùi DB. API cũ thiếu ngữ cảnh `app.platform` nên không gán hoặc đóng khoản nạp, không ghi hoặc sửa số hóa đơn được. Nạp tự động vẫn chạy. Ở lần đầu chưa có ảnh Admin trước đó, kiểm tra dịch vụ mồ côi sau khi khôi phục compose cũ.

## Bật trang giới thiệu (`saas-web`) lần đầu

Workflow Deploy chỉ chép ảnh, nên làm tay một lần **sau khi** deploy bản có `saas-web`:

1. Chép `compose.yml` và `compose.shared.yml` mới vào `~/saas-miniapp/`, rồi `docker compose -f compose.yml -f compose.shared.yml up -d --no-build`.
2. Chép `edge-site.caddy` vào `~/edge/conf/sites/saas-miniapp.caddy`, chạy `caddy validate` rồi `caddy reload` (Caddy dùng chung: kiểm kỹ trước khi reload).
3. Mở `https://saas.dienmaykimbien.com.vn`, rồi đặt biến `WEB_DOMAIN` trên GitHub để các lần deploy sau tự kiểm trang này.

## SMTP nền tảng (Brevo)

1. Brevo → Senders, domains → thêm tên miền gửi, chọn **Manual**, thêm các bản ghi DNS Brevo đưa (mã `brevo-code`, 2 CNAME DKIM). Tên miền đã có DMARC thì giữ bản ghi cũ, không thêm bản thứ hai.
2. Brevo → SMTP & API → **Generate SMTP key** (chủ dự án tự tạo, không gửi qua chat).
3. Trên máy chủ, trong `~/saas-miniapp`: `./set-smtp.sh smtp-relay.brevo.com 587 <SMTP login> no-reply@<tên miền>`, dán SMTP key khi được hỏi (không hiện). Script ghi `.env` (quyền 600) và chạy lại `saas-api`.
4. Thử: `docker compose -f compose.yml -f compose.shared.yml exec saas-api node dist/scripts/test-mail.js <email của bạn>`.

## Đăng nhập Google, Facebook

1. Tạo ứng dụng ở Google Cloud Console và Meta for Developers (chủ dự án tự làm, không gửi khóa qua chat). Đường quay về: `<PORTAL_URL>/api/auth/oauth/callback/google` và `<PORTAL_URL>/api/auth/oauth/callback/facebook`.
2. Workflow Deploy chỉ chép ảnh: chép `compose.yml` và `set-oauth.sh` mới vào `~/saas-miniapp/`.
3. Trên máy chủ, trong `~/saas-miniapp`: `./set-oauth.sh google` (hoặc `facebook`), dán Client ID rồi Client secret khi được hỏi (secret không hiện). Script ghi `.env` (quyền 600) và chạy lại `saas-api`.
4. Mở trang đăng nhập: nhà cung cấp đủ khóa thì hiện nút. Bỏ trống thì nút ẩn, mọi thứ khác chạy như cũ.

## Lần đầu

1. Trỏ DNS các tên miền (Portal, Admin, API, runtime, web) về máy chủ.
2. Trong `saas-infra/deploy`: `cp env.example .env`, điền giá trị (khóa sinh bằng `openssl rand -base64 48`). Không commit `.env`.
3. `docker compose up -d --build`
4. Kiểm: `docker compose ps` (saas-api, saas-portal, saas-admin healthy; migrate exited 0), `curl https://<API_DOMAIN>/health/ready`.
5. Đăng ký tài khoản quản trị trên Portal, rồi cấp quyền quản trị nền tảng:
   `docker compose run --rm --no-deps migrate node dist/scripts/platform-admin.js <email> --role SUPER`
   Dùng dịch vụ `migrate` vì chỉ nó có quyền quản trị DB; `saas-api` không giữ mật khẩu đó.

## Xác nhận đơn qua Zalo Checkout

1. Chép `compose.yml` mới lên máy chủ, để `ZALO_CHECKOUT_ENV` trống rồi deploy.
2. Nhập Private key của Mini App (không hiện khi gõ): `docker compose run --rm --no-deps migrate node dist/scripts/zalo-checkout-key.js <Mini App ID> <Zalo App ID>`
3. Khai ở trang quản lý Mini App: Notify URL của COD là `https://<API_DOMAIN>/v1/public/webhooks/zalo-checkout/notify`, Callback URL là `https://<API_DOMAIN>/v1/public/webhooks/zalo-checkout/callback`.
4. Đặt `ZALO_CHECKOUT_ENV=sandbox` trong `.env`, chạy `docker compose up -d saas-api`. Muốn tắt thì để trống lại.

## Cập nhật ảnh nền và GitHub Actions

Ảnh nền trong `saas-infra/docker/*.Dockerfile` ghim theo digest, action trong `.github/workflows/` ghim theo SHA, nên bản vá **không tự vào**. Mỗi tháng một lần: lấy digest mới (`docker buildx imagetools inspect node:24-bookworm-slim`), SHA mới (`git ls-remote https://github.com/<action> refs/tags/<bản>`), sửa rồi mở PR cho CI dựng lại. `postgres:16` và `caddy:2` để theo tag vì đổi ảnh là chạy lại DB thật.

## Cập nhật phiên bản

`docker compose up -d --build`: dựng lại ảnh, `migrate` chạy migration mới trước, rồi `saas-api` khởi động lại. Migration lỗi thì `saas-api` giữ nguyên không khởi động bản mới; xem `docker compose logs migrate`.

## Sao lưu

- Bản sao nằm ở `saas-infra/deploy/backups/` trên máy chủ: `db-<thời điểm>.dump` (pg_dump custom), `media-<thời điểm>.tar.gz`, giữ `BACKUP_KEEP_DAYS` ngày.
- `backups/last-status`: `OK …` hoặc `FAIL …` của lần gần nhất, gồm kết quả diễn tập khôi phục (số migration, số shop, tài khoản, đơn; RLS còn bật).
- Sao lưu ngay: `docker compose exec backup /backup/backup.sh`; diễn tập: `docker compose exec backup /backup/restore-check.sh`.
- **Phải chép thư mục `backups/` ra nơi khác** (máy khác hoặc kho lưu trữ tại VN). Máy chủ hỏng thì bản sao nằm cùng máy cũng mất (S90).

## Khôi phục khi có sự cố

Chỉ thực hiện khi đã được duyệt. Giữ nguyên DB và volume ảnh hiện tại. Chặn ghi, sao lưu trạng thái hiện tại ra máy khác và kiểm tra dung lượng trống. Chỉ dùng cặp dump và ảnh đáng tin cậy, cùng thời điểm, đã đối chiếu với bản lưu ngoài máy. Diễn tập kiểm cả gzip và danh sách trong tar khi có MEDIA_DIR. Phải giải nén thử trước khi chuyển dịch vụ.

Tại thư mục triển khai trên VPS dùng chung, chạy trong shell riêng. Máy riêng bỏ đối số `-f compose.shared.yml`. Thay giá trị STAMP bằng thời điểm bản sao đã chọn.

```sh
set -eu
STAMP=YYYYMMDD-HHMMSS
dc() { docker compose -f compose.yml -f compose.shared.yml "$@"; }
dc run --rm --no-deps --entrypoint /backup/restore-check.sh backup "/backups/db-$STAMP.dump"
volume="saas-media-$STAMP"
if docker volume inspect "$volume" >/dev/null 2>&1; then exit 1; fi
docker volume create "$volume"
dc run --rm --no-deps -v "$volume:/restore" --entrypoint sh backup -ec '
  test -z "$(ls -A /restore)"
  tar -xzf "/backups/media-$1.tar.gz" -C /restore
  du -sh /restore
' sh "$STAMP"
```

Đối chiếu số tệp và mở thử ảnh của nhiều cửa hàng. Nếu bất kỳ bước nào lỗi, dừng và giữ nguyên bản đang chạy. Khôi phục dump vào **DB trống trên máy phục hồi riêng** có role saas_app cùng cấu hình. Dùng `pg_restore --exit-on-error --single-transaction` và kiểm migration, RLS, số shop, số đơn và sổ Credit. Chuyển cả volume ảnh mới sang máy phục hồi, khai báo volume đó bằng `volumes.media.external: true` và `volumes.media.name` trong cấu hình Compose phục hồi cho cả API và backup. Kiểm tra cấu hình bằng `docker compose config --quiet` với đầy đủ các file, kể cả file dùng chung nếu có. Chạy thử ngoại tuyến với phiên bản API tương thích, tắt tác vụ gửi thông báo và thanh toán. Chỉ chuyển lưu lượng sau khi đã đối soát các giao dịch phát sinh từ thời điểm sao lưu, xác minh ảnh, quyền và kiểm tra sống. Giữ bản cũ để có thể quay lại.

## Thử trên máy local

Thêm vào `.env`: `CADDY_GLOBAL_OPTIONS=local_certs`, `HTTP_PORT=8080`, `HTTPS_PORT=8443`, tên miền đuôi `.test`, rồi gọi bằng `curl -k --resolve portal.saas.test:8443:127.0.0.1 https://portal.saas.test:8443/login`.
