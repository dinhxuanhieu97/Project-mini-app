# 07 — Runbook: chạy local

> **Đọc file này khi:** cài máy mới, chạy API / Portal / Mini App trên máy, tạo dữ liệu demo, giả lập SePay, cấp quyền quản trị, gặp lỗi khi chạy local.
> **Nguồn sự thật cho:** yêu cầu cài đặt, lệnh, cổng, biến môi trường, dữ liệu demo, kiểm tra sống, sự cố thường gặp **ở local**.
> **Không chứa:** triển khai lên máy chủ, sao lưu, Caddy (xem [`../saas-infra/deploy/README.md`](../saas-infra/deploy/README.md)), bảng và migration (xem [`03-data-model.md`](03-data-model.md)).

Không dùng DB production để kiểm thử. Không ghi mật khẩu, khóa thật vào tài liệu hay `.env.example`.

---

## 1. Bố cục

Một pnpm workspace ở gốc repo ([`../PROJECT_STRUCTURE.md`](../PROJECT_STRUCTURE.md)):

| Gói | Thư mục | Cổng |
|---|---|---|
| `api` | `saas-api` | 4100 |
| `portal` | `saas-portal` | 3200 |
| `runtime` | `saas-apps` | 5173 |
| `@saas/schema`, `@saas/blocks` | `saas-shared/*` | — |

## 2. Cần cài

- **Node ≥ 22**, pnpm **10.28**. Trên máy chủ dự án, Node Homebrew lỗi thiếu thư viện, nên dùng bản nvm:
  ```bash
  export PATH=$HOME/.nvm/versions/node/v24.14.0/bin:$PATH
  ```
- **PostgreSQL 16** ở `localhost:5432` (Homebrew). Hoặc `saas-infra/docker-compose.yml`; khi dùng Docker thì đổi cổng thành 5433 trong `.env`.
- Chép `.env.example` thành `.env` ở gốc. Portal đọc thêm `saas-portal/.env.local` nếu cần đổi `API_URL`, `RUNTIME_URL`.

## 3. Chạy lần đầu

```bash
pnpm install
pnpm db:setup      # tạo role saas_app (NOBYPASSRLS), DB saas_miniapp_dev + saas_miniapp_test, chạy migration
pnpm typecheck
pnpm test          # 5 gói; API chạy cả integration trên DB *_test, gồm test chéo tenant
pnpm seed:demo     # tạo và xuất bản shop demo "Luna Spa", in đường dẫn ?merchantId=…
```

Xong khi: `pnpm test` qua hết, `seed:demo` in ra đường dẫn Mini App.

## 4. Lệnh và cổng

| Lệnh (ở gốc) | Làm gì |
|---|---|
| `pnpm dev:api` | API ở `:4100`, tự nạp lại khi sửa `saas-api/src` hoặc `saas-shared/schema/src` |
| `MAIL_LOG=1 pnpm dev:api` | như trên, thư in ra màn hình thay vì gửi |
| `pnpm dev:portal` | Portal ở `:3200` |
| `pnpm dev:runtime` | Mini App ở `:5173` |
| `pnpm typecheck` / `pnpm test` | kiểm kiểu / chạy test mọi gói |
| `pnpm --filter api test:int` | chỉ test integration của API |
| `pnpm --filter api migrate` | chạy migration còn thiếu (dùng `DATABASE_ADMIN_URL`) |
| `pnpm seed:demo` | tạo lại shop demo; **ghi đè giao diện đã sửa** của shop demo |
| `SEED_CONTENT_ONLY=1 pnpm seed:demo` | chỉ thêm nội dung còn thiếu, không đụng giao diện |
| `pnpm --filter api platform-admin <email>` | cấp quyền quản trị nền tảng; `--revoke` thu lại; `--list` liệt kê |

Trong Claude Code: `.claude/launch.json` có 4 cấu hình `api`, `api-maillog`, `portal`, `runtime`, dùng với `preview_start`.

### 4.1 Xem Mini App

1. `pnpm dev:api` và `pnpm dev:runtime`.
2. Mở đường dẫn `seed:demo` in ra: `http://localhost:5173/?merchantId=<id>`.
3. Sửa giao diện trong Portal, xuất bản, tải lại trang Mini App để thấy bản mới.

### 4.2 Portal

1. `pnpm dev:api`, `pnpm dev:runtime` (để có QR xem thử), `pnpm dev:portal`.
2. Mở `http://localhost:3200`. Đăng nhập bằng tài khoản demo (ghi trong `saas-api/scripts/seed-demo.ts`, chỉ dùng local) hoặc đăng ký shop mới.
3. Chỉ chạy **một** tiến trình Portal (khóa làm mới token nằm trong bộ nhớ, S24).
4. Xác thực 2 lớp là tùy chọn: bật/tắt ở **Cài đặt** (`/account`) (BR-070). Dùng ứng dụng xác thực trên điện thoại, hoặc tính mã từ khóa hiện dưới mã QR. Lưu khóa và mã khôi phục của tài khoản demo ở chỗ riêng, không ghi vào repo.
5. Thử mời thành viên: chạy API với `MAIL_LOG=1`, mời ở `/members`, lấy link `/invite?token=…` trong log.

## 5. Biến môi trường

Mẫu đầy đủ, có chú thích: [`../.env.example`](../.env.example).

| Biến | Dùng cho | Local | Production |
|---|---|---|---|
| `DATABASE_URL` | API, role `saas_app` | có sẵn trong mẫu | **bắt buộc**, role không vượt RLS |
| `DATABASE_ADMIN_URL` | migration, `db:setup`, `platform-admin` | superuser local | chỉ dùng lúc migrate |
| `TEST_DATABASE_URL`, `TEST_DATABASE_ADMIN_URL` | test integration | DB `*_test` | — |
| `PORT` | cổng API | 4100 | |
| `RUNTIME_VERSION` | phiên bản runtime đã duyệt (ADR-001 D2) | 1 | khớp bản trên Zalo |
| `JWT_SECRET` | ký access token, ≥ 32 ký tự | giá trị dev | **ngẫu nhiên riêng** |
| `SECRET_KEY` | mã hóa mật khẩu SMTP của shop, ≥ 32 ký tự | giá trị dev | **ngẫu nhiên riêng**; đổi khóa thì shop nhập lại mật khẩu |
| `ALERT_INTERVAL_MS` | chu kỳ việc nền; < 1000 là tắt | 10000 | |
| `PORTAL_URL` | liên kết trong thư | `http://localhost:3200` | địa chỉ Portal thật |
| `MAIL_LOG` | in thư ra log | `1` khi cần | không đặt |
| `PLATFORM_SMTP_*` | thư hệ thống (đặt lại mật khẩu, xác minh, mời thành viên, nhắc gói, nhắc hóa đơn) | bỏ trống | bắt buộc. Brevo: `smtp-relay.brevo.com`, cổng 587, `USER` là SMTP login `…@smtp-brevo.com`, `PASSWORD` là SMTP key, `PLATFORM_SMTP_FROM=no-reply@dienmaykimbien.com.vn` (bắt buộc với Brevo, API kiểm lúc khởi động). Đặt bằng `saas-infra/deploy/set-smtp.sh`; thử bằng `node dist/scripts/test-mail.js <email>` |
| `CORS_ORIGINS` | origin gọi API từ trình duyệt | `http://localhost:5173` | origin Mini App |
| `TRUST_PROXY` | tin `X-Forwarded-For` | mặc định loopback, mạng nội bộ | sau Caddy |
| `MEDIA_DIR`, `PUBLIC_BASE_URL` | lưu và phục vụ ảnh | `saas-api/.data/media`, `http://localhost:4100` | kho tại VN (ADR-001 D4) |
| `API_URL`, `RUNTIME_URL` | Portal gọi API, mở xem trước | `:4100`, `:5173` | |
| `PLATFORM_BANK_CODE`, `PLATFORM_BANK_ACCOUNT`, `PLATFORM_BANK_NAME`, `PLATFORM_SEPAY_KEY` | nạp Credit | bỏ trống = tài khoản demo, khóa `local-dev-platform-sepay-key` | bỏ trống = **tắt nạp** |
| `PLATFORM_VAT_RATE` | thuế suất ghi vào hóa đơn | bỏ trống = 10 | hỏi kế toán; `KCT` = không chịu thuế |

## 6. Giả lập SePay

SePay thật chưa nối (Q10). Ở local, gọi thẳng webhook bằng `curl`. Giá trị trong `<…>` lấy từ Portal hoặc DB dev, **không** dùng khóa thật.

**Tiền vào tài khoản shop** (khớp đơn chuyển khoản `DH-7K3D2Q`): tạo khóa ở Portal → Thanh toán → **Tạo khóa webhook mới**.
```bash
curl -s -X POST "localhost:4100/v1/public/webhooks/sepay?merchantId=<merchantId>" \
  -H 'content-type: application/json' -H 'authorization: Apikey <khóa webhook của shop>' \
  -d '{"id":1001,"transactionDate":"2026-12-08 10:00:00","accountNumber":"<số tài khoản shop>","content":"DH7K3D2Q","transferType":"in","transferAmount":350000,"referenceCode":"FT001"}'
```

**Nạp Credit** (mã nạp lấy ở Portal → Ví Credit):
```bash
curl -s -X POST localhost:4100/v1/public/webhooks/sepay-platform \
  -H 'content-type: application/json' -H 'authorization: Apikey local-dev-platform-sepay-key' \
  -d '{"id":2001,"transactionDate":"2026-12-08 10:05:00","accountNumber":"<tài khoản demo của nền tảng>","content":"NAP<mã>","transferType":"in","transferAmount":500000}'
```

Gửi lại cùng `id` thì trả `duplicate`, không cộng hai lần.

## 7. Kiểm tra sống

```bash
curl -s localhost:4100/health/live     # {"ok":true}
curl -s localhost:4100/health/ready    # kết nối được DB
curl -s "localhost:4100/v1/public/miniapp-launch?merchantId=<id demo>" | head -c 200
```

Portal: mở `:3200/login`. Mini App: mở đường dẫn của `seed:demo`.

## 8. Dữ liệu local

| Dữ liệu | Ở đâu | Ghi chú |
|---|---|---|
| DB dev, DB test | `saas_miniapp_dev`, `saas_miniapp_test` | test integration chỉ chạy trên DB test |
| Ảnh tải lên | `saas-api/.data/media` | không commit |
| Shop demo | **Luna Spa** | dữ liệu thử, được phép sửa |
| Shop của chủ dự án | **Nắng Spa** | **không sửa** |

## 9. Trước khi báo xong một thay đổi mã

- [ ] `pnpm typecheck` và `pnpm test` qua hết.
- [ ] Đụng dữ liệu shop: có test chéo tenant.
- [ ] Đổi giao diện: mở Portal hoặc Mini App xem tận mắt.
- [ ] Ghi kết quả vào `../decision.md`, cập nhật `../task.md`.
- [ ] Không commit `.env*`, `.next/`, `node_modules/`, `test-results/`, `.data/`.

## 10. Sự cố thường gặp

| Hiện tượng | Nguyên nhân | Cách xử lý |
|---|---|---|
| API dừng ngay: "role … có quyền vượt RLS" | `DATABASE_URL` dùng superuser | dùng role `saas_app`; chạy lại `pnpm db:setup` |
| `node` báo thiếu thư viện khi chạy | Node Homebrew trên máy lỗi | dùng Node của nvm (mục 2) |
| 5 test `sample-images` đỏ (`outdated: 0`) | shell đang lấy Node khác bản `.nvmrc` (ví dụ Node 26 Homebrew); `zlib` nén ảnh ra byte khác nên mã băm ảnh mẫu cũ không khớp (S108) | `nvm use`, kiểm `node -v` ra 24 rồi chạy lại |
| Mini App báo "Cửa hàng chưa mở" | shop chưa xuất bản, hoặc sai `merchantId` | chạy `pnpm seed:demo` hoặc xuất bản trong Portal |
| Chủ shop báo không nhận thư quên mật khẩu, xác minh, mời (bản thật) | email đó đã bấm "Huỷ đăng ký" trong Gmail, bị báo spam hoặc trả về lỗi, nên Brevo chặn (S116); API vẫn báo gửi xong | Brevo → Settings → Transactional emails → Blocked or Unsubscribed contacts: tìm email, xem lý do, mở chi tiết rồi gỡ chặn (mỗi lần một email). Nhật ký gửi: Transactional → Logs |
| Mini App lỗi CORS | origin không nằm trong `CORS_ORIGINS` | thêm origin vào `.env`, khởi động lại API |
| Kho mẫu, các bước bắt đầu lỗi bảng không tồn tại | thiếu migration | `pnpm --filter api migrate` |
| Không thấy thư | chưa cài SMTP | chạy `MAIL_LOG=1 pnpm dev:api`, xem thư trong log |
| Bị `429` khi thử nhiều lần | giới hạn tần suất theo IP (BR-054) | chờ theo `Retry-After`, hoặc khởi động lại API (bộ đếm trong bộ nhớ) |
