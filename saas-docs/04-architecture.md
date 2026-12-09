# 04 — Kiến trúc kỹ thuật, bảo mật và tích hợp

> **Đọc file này khi:** cần hiểu một request đi qua những lớp nào, đa tenant làm thế nào, chỗ đặt việc nền, cách xuất bản lên Zalo; trước khi thêm thành phần hạ tầng mới.
> **Nguồn sự thật cho:** các thành phần đang chạy, đường đi của request, lớp guard, việc nền, nguyên tắc bảo mật, chỗ lệch so với thiết kế 03/12.
> **Không chứa:** bảng và cột (xem [`03-data-model.md`](03-data-model.md)), từng route (xem [`05-api.md`](05-api.md)), luật nghiệp vụ (xem [`02-rules.md`](02-rules.md)), cách chạy và triển khai (xem [`07-runbook.md`](07-runbook.md), [`../saas-infra/deploy/README.md`](../saas-infra/deploy/README.md)). Cấu trúc thư mục: [ADR-002](decisions.md).

Mô tả hiện trạng mã ngày 08/12/2026. Thiết kế lúc lập kế hoạch (03/12) giữ ở [Phụ lục](#phụ-lục--thiết-kế-gốc-0312).

---

## 1. Thành phần

```
 Chủ shop (trình duyệt)                                   Khách (Zalo / trình duyệt)
        │ cookie HttpOnly saas_at, saas_rt                        │
        ▼                                                         ▼
 ┌────────────────────────────┐                     ┌──────────────────────────────┐
 │ saas-portal  (Next 15, :3200)│                     │ saas-apps  (Vite + React, :5173)│
 │ • trang Portal (features/*) │                     │ • Mini App chung cho mọi shop │
 │ • BFF /api/auth/[action]    │                     │ • đọc merchantId từ query     │
 │ • BFF /api/proxy/[...path]  │                     │ • khối giao diện từ @saas/blocks│
 │ • middleware CSP có nonce   │                     └──────────────┬───────────────┘
 └──────────────┬─────────────┘                                    │ /v1/public/* (CORS)
                │ Bearer access token (máy chủ → máy chủ)          │
                ▼                                                  ▼
 ┌──────────────────────────────────────────────────────────────────────────────────┐
 │ saas-api  (NestJS 11, :4100) — modular monolith, một thư mục một nghiệp vụ        │
 │  auth · apps · content · orders · payments · bookings · alerts · templates ·      │
 │  setup · profile · entitlements · wallet · platform · public                      │
 │  guard: AuthGuard → MerchantRoles → BuilderWrite / VerifiedEmail / PlatformAdmin   │
 │  việc nền trong tiến trình: AlertDispatcher (thư shop, nhắc gói, nhắc hóa đơn)    │
 └──────┬──────────────────────────┬───────────────────────────┬────────────────────┘
        │ role saas_app (RLS)       │ ảnh                        │ SMTP
        ▼                           ▼                            ▼
   PostgreSQL                  MEDIA_DIR (đĩa)            SMTP của shop / nền tảng
   (migration 001–023)         /<merchant_id>/<media_id>
        ▲
        │ webhook /v1/public/webhooks/sepay?merchantId=…      (tiền vào tài khoản shop)
        │ webhook /v1/public/webhooks/sepay-platform           (tiền nạp Credit)
     SePay
```

**Gói dùng chung (`saas-shared/`):**
- `@saas/schema`: Zod cho App Config, khối, nội dung, đơn, lịch, lỗi. Dùng ở **cả API, Portal và Mini App**, nên một luật validate chỉ viết một lần.
- `@saas/blocks`: component React của 11 loại khối. Mini App dùng để hiện cho khách; Portal dùng để **xem trước trong Builder và Kho mẫu**. Nhờ vậy khung xem trước khớp với app thật.

**Chưa có** (cố ý, để giữ pilot gọn): Redis, hàng đợi riêng, object storage, worker tách tiến trình, CDN. Lý do và điều kiện thêm: mục 9.

## 2. Năm nguyên tắc bất biến

1. **Một runtime chung, cấu hình riêng từng shop.** Đổi giao diện chỉ đổi dữ liệu, không đổi mã, nên không phải nộp lại Zalo. Thêm loại khối thì tăng `RUNTIME_VERSION` và nộp runtime mới ([ADR-001](decisions.md) D2).
2. **Tách shop ở tầng DB, không chỉ ở tầng mã.** Mọi truy vấn dữ liệu shop chạy trong `DbService.withMerchant()`; quên đặt ngữ cảnh thì RLS trả rỗng chứ không lộ dữ liệu (BR-050).
3. **Trình duyệt không cầm token.** Portal đổi cookie HttpOnly thành Bearer ở máy chủ (BR-004).
4. **Máy chủ quyết định tiền.** Giá, tổng đơn, số Credit, đối soát đều tính ở API hoặc trong hàm DB; số do Client gửi chỉ để so (BR-010).
5. **Controller không đụng DB.** Controller nhận, validate, gọi service, trả. Test `controller-layering.spec.ts` chặn việc import `DbService` vào controller ([ADR-002](decisions.md)).

---

## 3. Đường đi của request

### 3.1 Portal → API (người dùng đã đăng nhập)

1. Trình duyệt gọi `/api/proxy/v1/manage/...` trên chính Portal. Cookie `saas_at` (access), `saas_rt` (refresh, 30 ngày) đi kèm: `httpOnly`, `sameSite=strict`, `secure` khi production.
2. BFF kiểm `Origin` trùng `Host` với các phương thức ghi (`checkOrigin`), lấy IP thật từ `X-Forwarded-For`.
3. BFF gắn `Authorization: Bearer <access>` rồi chuyển tiếp tới `API_URL`.
4. API trả `401` vì access hết hạn (15 phút) → BFF gọi làm mới bằng refresh **một lần cho mọi request song song cùng cookie** (`createRefresher` + `InMemoryLock`, giữ kết quả 30 giây), ghi cookie mới, gửi lại request.
5. Refresh bị dùng lại → API thu hồi cả family (`REFRESH_REUSED`) → BFF xóa cookie, Portal về trang đăng nhập.

Đăng nhập, đăng ký, đăng xuất, làm mới đi qua `/api/auth/[action]`: chỉ `login` và `register` ghi cookie; `logout` xóa cookie và thu hồi phiên ở API.

> `InMemoryLock` chỉ đúng khi Portal chạy **một tiến trình**. Chạy nhiều bản thì cần `RedisLock` (đang là stub, S24).

### 3.2 Bên trong API

```
request ─► trust proxy (IP) ─► publicRateLimit (1200/phút/IP) ─► body parser (json 512kb, ảnh raw)
        ─► CORS (CORS_ORIGINS) ─► router ─► AuthGuard (JWT HS256, shop theo header x-merchant-id)
        ─► MerchantRoles(...) ─► BuilderWrite (gói còn hạn) / VerifiedEmail ─► controller
        ─► service ─► DbService.withMerchant(merchantId, tx => …) ─► PostgreSQL (RLS)
```

| Guard / decorator | Kiểm gì | Lỗi |
|---|---|---|
| `AuthGuard` | access token hợp lệ; header `x-merchant-id` có mặt (route của shop); người dùng là thành viên shop đó; shop không bị tạm ngưng | `401 UNAUTHENTICATED`, `400 MERCHANT_REQUIRED`, `403 NOT_A_MEMBER`, `403 MERCHANT_SUSPENDED` |
| `@MerchantRoles(...)` | vai trò trong shop (BR-001) | `403 FORBIDDEN` |
| `@BuilderWrite()` | gói chưa hết hạn (khóa mềm, BR-062) | `402 PLAN_EXPIRED` |
| `@VerifiedEmail()` | email đã xác minh (BR-006) — xuất bản, rollback | `403 EMAIL_NOT_VERIFIED` |
| `PlatformAdminGuard` | người dùng có trong `platform_admins` (BR-066) | `403 NOT_PLATFORM_ADMIN` |

Giới hạn tần suất riêng từng luồng (đăng nhập, đăng ký, thư, đặt đơn, đặt lịch) ở BR-054 và `src/common/rate-limits.ts`.

### 3.3 Mini App → API (khách)

1. Mini App mở với `?merchantId=<uuid>` (sau T4: đường dẫn `zalo.me/s/<appId>/?merchantId=…`).
2. Gọi `GET /v1/public/miniapp-launch?merchantId=…` → nhận bản phát hành đang chạy (App Config + hồ sơ shop). Có `&preview=<mã>` thì nhận **bản nháp** (mã 30 phút, BR-036).
3. Gọi các route `/v1/public/*` để lấy nội dung, giờ trống, đặt đơn, đặt lịch. API tự đặt ngữ cảnh shop theo `merchantId`; shop tạm ngưng hoặc chưa xuất bản thì không trả.
4. Đặt đơn và đặt lịch gửi `clientRef` (uuid) để gửi lại không tạo trùng; xem lại đơn bằng `GET /v1/public/orders/:clientRef`.
5. **Không tin `merchantId` cho dữ liệu riêng tư.** Hiện khách chưa đăng nhập, nên chỉ ai giữ `clientRef` mới xem được đơn của mình. Khi có đăng nhập Zalo (T4), dữ liệu của khách gắn với `(merchant_id, zalo_user_id)` ([ADR-001](decisions.md) D5).

### 3.4 Webhook SePay

| Webhook | Xác thực | Làm gì |
|---|---|---|
| `POST /v1/public/webhooks/sepay?merchantId=…` | header `Authorization` so với `payment_accounts.webhook_key_hash` của shop | ghi `bank_transactions` một lần, tìm mã `DH-…` trong nội dung, cộng `paid_amount` hoặc ghi `review` (BR-013) |
| `POST /v1/public/webhooks/sepay-platform` | khóa so **trong hàm DB** `wallet_topup` với `platform_secrets` | ghi `platform_bank_transactions`, khớp mã `NAP…`, cộng Credit, tạo hóa đơn chờ xuất (BR-063) |

Khóa webhook nền tảng kiểm trong DB, nên kể cả bị chèn SQL vào API cũng không tự cộng Credit được.

---

## 4. Đa tenant

- **Một DB, một schema, cột `merchant_id` + RLS.** Chi tiết policy, FK kép, quyền theo cột: [`03-data-model.md`](03-data-model.md) mục 1 và 14.
- `withMerchant(id, fn)` mở transaction, `set_config('app.merchant_id', id, true)`, chạy `fn`. Hết transaction thì giá trị tự mất, nên connection trả về pool không mang ngữ cảnh shop cũ.
- API **dừng khởi động** nếu role DB là superuser hoặc BYPASSRLS (`assertAppRole` trong `main.ts`).
- Việc cần nhìn nhiều shop (tác vụ nền, webhook nền tảng, quản trị) đi qua **hàm SECURITY DEFINER** chỉ trả đúng phần cần (mã shop, kết quả). Đọc nội dung sau đó vẫn qua `withMerchant`.
- Hạn mức theo gói tính bằng `plans.limits` + `entitlements` còn hạn, mức đã dùng đếm thẳng từ bảng dữ liệu (BR-060). Không có bảng bộ đếm.
- Test chéo tenant: mỗi nghiệp vụ có `test/*.int-spec.ts` chạy trên DB test, kiểm shop A không đọc, không sửa được dữ liệu shop B.

## 5. Builder, App Config và xuất bản

- **App Config** là JSON validate bằng `@saas/schema`: `theme`, `navigation` (2–5 tab), `pages` (10 trang hệ thống, mỗi trang tối đa 50 khối), khối thuộc 11 loại (BR-035).
- **Bản nháp** (`app_drafts`) có `revision`. Lưu gửi kèm `revision` đang có; lệch thì `409 REVISION_CONFLICT`, Portal báo có người khác vừa sửa.
- **Xuất bản** chụp bản nháp thành `app_releases` mới (`version` tăng dần, kèm `runtime_version`) và trỏ `apps.published_release_id` vào đó. **Rollback** chỉ đổi con trỏ sang bản cũ (BR-037).
- API **từ chối** xuất bản hoặc rollback config có khối mà runtime hiện tại không hỗ trợ (`422 NOT_PUBLISHABLE`).
- **Xem trước:**
  - trong Portal: Builder dựng khung điện thoại bằng chính component `@saas/blocks`, dữ liệu lấy từ API quản lý rồi đổi sang dạng Public API (`features/builder/lib/preview.ts`);
  - trên điện thoại: `POST .../preview-token` cấp mã 30 phút; QR mở Mini App với `&preview=<mã>`.
- **Nội dung** (sản phẩm, dịch vụ, tin, chi nhánh…) không nằm trong App Config. Khối chỉ chọn nguồn; Mini App gọi Public API lấy dữ liệu. Sửa nội dung thì khách thấy ngay (BR-030).
- Ảnh lưu đĩa ở `MEDIA_DIR/<merchant_id>/<media_id>`, phục vụ qua `PUBLIC_BASE_URL`. Ảnh mẫu của Kho mẫu: BR-042.

## 6. Việc nền

Một bộ hẹn giờ trong tiến trình API (`AlertDispatcher`, chu kỳ `ALERT_INTERVAL_MS`). Mỗi lượt chạy lần lượt, lỗi của việc này không chặn việc kia:

| Việc | Nguồn | Gửi tới |
|---|---|---|
| Thư báo shop: đơn mới, đã trả, lịch mới, nhắc lịch | `alert_events` (ghi cùng transaction với nghiệp vụ) | email người nhận của shop, qua **SMTP của shop** (BR-016) |
| Nhắc gia hạn gói 7d / 1d / hết hạn | `enqueue_plan_reminders` → `plan_reminders` | email các OWNER, qua **SMTP nền tảng** (BR-065) |
| Nhắc hóa đơn Credit quá 24 giờ chưa ghi số | `claim_invoice_reminder` | email quản trị nền tảng (BR-064) |

Gửi lỗi thì thử lại 1, 2, 4, 8 phút, tối đa 5 lần; sự kiện quá 6 giờ thì bỏ. `MAIL_LOG=1` in thư ra log thay vì gửi (dev).

> Chạy nhiều bản API cùng lúc thì việc nền chạy song song. Hàng đợi đã chống gửi trùng bằng khóa duy nhất và `claim_*`, nhưng chưa thử tải nhiều bản. Pilot chạy **một bản API**.

## 7. Bảo mật

| Lớp | Cách làm |
|---|---|
| Mật khẩu | scrypt; 10–128 ký tự; khóa 15 phút sau 20 lần sai, giới hạn 5 lần sai mỗi IP + email trong 15 phút (BR-002, BR-003) |
| Phiên | JWT HS256 15 phút (`JWT_SECRET`); refresh 30 ngày lưu băm SHA-256, xoay vòng, dùng lại thì thu hồi cả family |
| Token trong trình duyệt | không có: cookie HttpOnly + BFF (BR-004) |
| CSRF | cookie `sameSite=strict` + BFF kiểm `Origin` |
| CSP | `middleware.ts` của Portal gắn CSP có nonce cho mỗi lần tải trang (`lib/csp.ts`) |
| CORS | API chỉ cho origin trong `CORS_ORIGINS`, không bật credentials |
| IP thật | `TRUST_PROXY`; mặc định chỉ tin loopback và mạng nội bộ |
| Bí mật của shop | khóa webhook SePay lưu băm; mật khẩu SMTP mã hóa AES-256-GCM bằng `SECRET_KEY`; không trả về Client |
| Dữ liệu tiền | sổ cái Credit và lịch sử hóa đơn chỉ ghi thêm (trigger); số dư đổi qua hàm DB |
| Chủ shop | 2FA (TOTP) tùy chọn, bật/tắt ở trang Cài đặt; nhật ký bảo mật chỉ thêm dòng (BR-070, BR-072) |
| Quản trị nền tảng | cấp bằng lệnh DB; mọi thao tác ghi đòi nhập lại mật khẩu (BR-066) |
| Hạ tầng | Caddy làm TLS và reverse proxy; Postgres không mở ra ngoài; sao lưu hằng ngày ([`../saas-infra/deploy/README.md`](../saas-infra/deploy/README.md)) |
| Sức khỏe | `GET /health/live` (tiến trình sống), `GET /health/ready` (kết nối được DB) |

**Chưa có, nằm trong lộ trình:** nhật ký hoạt động ≥ 12 tháng cho mọi thao tác (hiện chỉ có nhật ký thành viên và 2FA), xuất và xóa dữ liệu shop (ADR-001 D5, sau pilot).

## 8. Xuất bản lên Zalo

- **Mô hình B** cho phát triển và Testing: một Mini App chung của nền tảng, shop phân biệt bằng `merchantId` ([ADR-001](decisions.md) D1). Production chỉ bật mô hình B khi Zalo trả lời các câu hỏi mở.
- Mô hình A (mỗi shop một App ID) phải chuyển được mà không viết lại: runtime nhận `merchantId` từ query **hoặc** hằng số lúc build.
- **Hiện trạng:** runtime chạy trong trình duyệt, chưa tích hợp `zmp-sdk`, chưa đăng nhập Zalo, chưa có bảng `zalo_apps`. Việc này là mốc **T4**, chờ App ID (Q08). Danh sách việc: [`08-pilot.md`](08-pilot.md).
- Chỉ build và nộp runtime mới khi thêm loại khối, đổi tên, icon hoặc quyền. Giao diện và nội dung của shop cập nhật động.

## 9. Lệch so với thiết kế 03/12

| Thiết kế 03/12 (Phụ lục) | Hiện trạng | Lý do / khi nào đổi |
|---|---|---|
| Redis cho cache, rate limit, session | Không có. Rate limit trong bộ nhớ từng tiến trình | Pilot một bản API. Thêm khi chạy nhiều bản (S24) |
| Worker + hàng đợi (BullMQ / pg-boss) | Bộ hẹn giờ trong API, hàng đợi là bảng Postgres | Đủ cho pilot; tách khi gửi ZNS hoặc build Mini App tự động |
| Object storage S3/R2 | Đĩa (`MEDIA_DIR`) | ADR-001 D4: R2 chỉ cho dữ liệu giả; Production dùng lưu trữ tại VN |
| `tenant_id`, `SET app.tenant_id` | `merchant_id`, `set_config` trong transaction | Cùng ý tưởng, đổi tên theo đối thủ |
| `app_versions`, `published_version_id` | `app_drafts` + `app_releases`, `published_release_id` | Tách nháp và bản phát hành bất biến |
| Preview là iframe chạy runtime qua `postMessage` | Builder dựng khối bằng `@saas/blocks`; QR mở runtime thật | Không cần iframe; ADR-001 D2 cấm iframe trong Mini App |
| `plan_limits`, `tenant_features`, bộ đếm usage | `plans.limits` + `entitlements`, đếm thẳng | Không lệch số |
| `customers (tenant_id, zalo_user_id)` | Chưa có; khách đặt bằng tên, SĐT | T4 |
| ZaloPay, `PaymentProvider` interface | Chỉ COD + chuyển khoản SePay | Sau pilot |
| ZNS, OA, email qua HTTP API | Email qua SMTP (của shop và nền tảng) | Q11 chọn nhà cung cấp SMTP |
| Public API key, webhook ra ngoài, connector | Chưa có | Sau pilot |
| Railway | Docker + Caddy trên VPS dùng chung (pilot) | Production tại VN (ADR-001 D4) |
| Repo mới, package `@platform/*` | Một pnpm workspace `saas-*`, gói `@saas/*` | ADR-002 |

---

## Phụ lục — Thiết kế gốc 03/12

> Chép nguyên văn từ bản phân tích 03/12 (mục 3). Là thiết kế lúc lập kế hoạch, **không phải hiện trạng**; chỗ lệch ở mục 9.

### G.1 Kiến trúc tổng thể

```
                 ┌──────────────────────────── Control plane ───────────────────────────┐
 Chủ shop ──▶   │ Portal (Next.js)                                                       │
 (web)          │  • Builder kéo thả → lưu "App Schema" (JSON, có phiên bản)             │
                │  • CMS: sản phẩm, đơn, khách, voucher, loyalty, báo cáo                │
                │  • Billing: gói, add-on, hóa đơn                                       │
                └───────────────┬───────────────────────────────────────────────────────┘
                                │ REST (tenant-scoped, JWT + RBAC)
                ┌───────────────▼───────────────────────────────────────────────────────┐
                │ Core API (NestJS, modular monolith)                                    │
                │  tenants · apps · catalog · orders · bookings · payments · loyalty     │
                │  customers/CRM · notifications(ZNS) · webhooks · billing · audit       │
                └──┬──────────────┬──────────────┬───────────────┬──────────────────────┘
                   │              │              │               │
              PostgreSQL     Redis (cache,   Object storage   Worker (queue: BullMQ/pg-boss)
              (RLS theo      rate limit,     (S3/R2: ảnh,     • gửi ZNS, webhook retry
               tenant_id)    session)         bundle)          • build & deploy Mini App
                                                               • đối soát thanh toán
                   ▲
 Khách hàng ──▶ Zalo Mini App "Runtime" (React + zmp-ui + zmp-sdk)
 (trong Zalo)    • 1 codebase cho mọi tenant, render giao diện từ App Schema
                 • zmp-sdk: getUserInfo, getPhoneNumber (token → server đổi SĐT), followOA,
                   payment, openShareSheet, QR/deeplink
```

**Nguyên tắc cốt lõi: dùng một runtime chung và cấu hình riêng cho từng tenant.** Mọi Mini App của khách đều dùng chung một bundle runtime. Khác nhau chỉ ở `tenantId`/`appId` (nhúng lúc build hoặc tra theo Zalo App ID khi chạy) và App Schema tải từ API. Nhờ vậy, sửa lỗi một lần là áp dụng cho mọi khách. Khi chủ shop đổi giao diện trong Builder, thay đổi hiện ngay mà **không cần nộp lại Zalo review**, vì chỉ dữ liệu thay đổi, mã không đổi. **[Cần xác minh]** chính sách Zalo về việc thay đổi nội dung động sau khi duyệt.

### G.2 Builder và App Schema

- **Schema dạng JSON có phiên bản.** Mỗi trang (`pages[]`) gồm `blocks[]`. Mỗi block có dạng `{type, props, dataBinding, visibility}`. Theme gồm màu, font, bo góc và logo. Navigation gồm tab bar và route.
- **Block registry.** Mỗi loại block gồm: (1) component React trong runtime, (2) form cấu hình props (định nghĩa bằng JSON Schema → tự sinh form trong Portal), (3) thumbnail. Thêm block mới chỉ cần đăng ký thêm, không sửa lõi.
- **Editor.** Dùng dnd-kit cho kéo thả. Preview là iframe chạy **chính runtime** ở chế độ web, kích thước điện thoại, nhận schema nháp qua `postMessage`. Nhờ vậy preview khớp 1:1 với app thật.
- **Draft → Publish.** Lưu `app_versions` (bất biến). Publish chỉ chuyển con trỏ `published_version_id`, rollback được bằng một thao tác.
- **Template.** Template là App Schema mẫu kèm dữ liệu demo. "100+ mẫu" thực chất là tổ hợp block × theme × ngành.
- **Kiểm tra.** Validate schema bằng Zod ở cả Portal và API. Runtime gặp block lạ thì bỏ qua, không làm sập app.

### G.3 Đa tenant (multi-tenancy)

- **Một DB, một schema, cột `tenant_id` + Row-Level Security** của Postgres. Đặt `SET app.tenant_id` cho mỗi request qua interceptor của NestJS. Cách này rẻ và đủ cho vài nghìn tenant. Tenant Enterprise có thể tách DB riêng sau.
- **Định danh khách hàng cuối theo tenant.** Zalo user ID khác nhau giữa các Mini App. Vì vậy `customers` có unique `(tenant_id, zalo_user_id)`. SĐT lấy qua `getPhoneNumber` → token → server gọi Zalo API đổi ra số, cần secret key của app đó. **[Cần xác minh]** quy trình xin quyền SĐT cho từng app.
- **Giới hạn theo gói.** Bảng `plan_limits` (số sản phẩm, dung lượng, lượt MiniGame, số ZNS) + middleware kiểm quota + bộ đếm usage.
- **Feature flag theo add-on.** Bảng `tenant_features`. API và runtime đều kiểm, ẩn block hoặc route chưa mua.

### G.4 Xuất bản lên Zalo (rủi ro kỹ thuật lớn nhất)

Có hai mô hình. **Phải xác minh với Zalo trước khi code.**

| | A. App ID của doanh nghiệp | B. Nền tảng sở hữu App ID |
|---|---|---|
| Cách làm | Chủ shop tạo Mini App trên mini.zalo.me (gắn với OA của họ), thêm tài khoản nền tảng làm thành viên/dev **[Cần xác minh]**, nhập App ID + secret vào Portal | Nền tảng tạo app thay khách |
| Ưu | App thuộc về khách, minh bạch, đúng tinh thần "không khóa chân" | Onboarding nhanh |
| Nhược | Onboarding nhiều bước; mỗi app phải qua Zalo review | Rủi ro pháp lý và sở hữu, khó chuyển giao, có thể vi phạm chính sách Zalo |
| Đề xuất (cập nhật 03/12) | Bán thêm thành gói **"App Zalo riêng"** cho khách cần thương hiệu riêng | **Mặc định**, giống miniapp.vn: một Mini App chung, đường dẫn `zalo.me/s/<appId>/?merchantId=…`, chỉ qua Zalo review một lần |

**Cập nhật sau khi xem builder.miniapp.vn ([`01-product.md`](01-product.md) Phụ lục A.1).** Đối thủ dùng **mô hình lai**: mặc định B ("Ứng dụng chung" + `merchantId`) và bán A ("Ứng dụng Zalo riêng", báo giá riêng). Khuyến nghị đổi thành **B trước, A sau**. Lý do: chủ dự án muốn dựng nền tảng rồi làm app demo; mô hình B cho phép demo ngay mà không cần mỗi shop tự đăng ký Zalo. **Điều kiện:** đọc Developer Program Agreement, danh sách ngành hàng hạn chế và quy trình xác minh của Zalo để chắc một Mini App chung được phục vụ nhiều merchant. Runtime phải đọc `merchantId` từ query/deeplink, lưu lại trong phiên và **không tin `merchantId` cho dữ liệu riêng tư**: đơn hàng và điểm của khách phải xác thực bằng Zalo user + phiên phía server. Khi khách chuyển sang app riêng, chỉ cần build cùng runtime với `merchantId` cố định.

**Pipeline deploy (worker).** Nhận yêu cầu → lấy runtime đúng phiên bản → nhúng `app-config.json` (App ID, tên, icon, màu) → `zmp deploy` (CLI) với token của app → lưu log → cập nhật trạng thái (Đang build / Chờ Zalo duyệt / Đã duyệt / Bị từ chối). Workspace đã có `apps/miniapp/deploy-zalo.sh` làm điểm khởi đầu. **[Cần xác minh]** CLI có chạy không tương tác trong CI được không, và token có hết hạn không.

Chỉ cần deploy lại khi runtime có bản mới hoặc khi đổi tên, icon hay quyền. Nội dung và giao diện được cập nhật động (mục G.1).

### G.5 Thanh toán

- **Chuyển khoản tự đối soát (VietQR + SePay/Casso webhook).** Đây là điểm mạnh có sẵn: giữ chỗ/giữ hàng, ân hạn, phân bổ khoản thu, idempotency, khóa theo thứ tự để tránh deadlock (đã xử lý trong PNTicket). Mỗi tenant dùng tài khoản ngân hàng riêng, tiền về thẳng shop, nền tảng không giữ tiền nên tránh được yêu cầu giấy phép trung gian thanh toán.
- **ZaloPay qua Checkout SDK của Mini App** (`zmp-sdk` Payment): mỗi tenant tự đăng ký merchant **[Cần xác minh]**. Sau đó bổ sung VNPay/MoMo.
- Thiết kế `PaymentProvider` thành interface (`createIntent`, `verifyWebhook`, `refund`) để thêm cổng mới mà không sửa module đơn hàng.

### G.6 Thông báo (ZNS/OA)

- ZNS dùng template do Zalo duyệt và gửi qua OA của doanh nghiệp. Mỗi tenant kết nối OA bằng OAuth và lưu refresh token đã mã hóa (KMS hoặc khóa ứng dụng). Worker gửi tin có retry, theo dõi quota và chi phí theo tin để tính lại cho khách.
- Lưu ý: workspace ghi nhận Railway gói free **chặn SMTP**. Kênh email cần nhà cung cấp gửi qua HTTP API.

### G.7 Tích hợp mở

- Public REST API với API key theo tenant, có scope và rate limit theo gói.
- Webhook ra ngoài: ký HMAC (`X-Signature`, timestamp), retry theo exponential backoff, lưu nhật ký giao nhận để chủ shop xem lại. Tương tự những gì miniapp.vn quảng cáo.
- Connector ưu tiên: Google Sheets (export đơn), KiotViet/Sapo (đồng bộ tồn kho), GHN/GHTK (giao hàng).

### G.8 Phi chức năng

| Hạng mục | Mục tiêu |
|---|---|
| Hiệu năng | Runtime tải lần đầu < 2,5s trên 4G; App Schema + catalog cache ở CDN/Redis, invalidate khi publish |
| Bảo mật | RBAC (đã có `permissions.ts`), 2FA cho chủ shop (đã có `totp.ts`), RLS, mã hóa secret Zalo/OA/ngân hàng, audit log (đã có) |
| Dữ liệu cá nhân | Tuân thủ Nghị định 13/2023 về bảo vệ dữ liệu cá nhân: xin đồng ý khi lấy SĐT, cho xuất/xóa dữ liệu khách |
| Vận hành | Correlation ID, `/health/live` và `/health/ready`, timeout + circuit breaker cho Zalo/SePay (trùng backlog **3E** của PNTicket) |
| Hạ tầng | Bắt đầu với Railway (đã quen); khi > ~200 tenant trả phí, cân nhắc VPS/Cloud tại Việt Nam để giảm độ trễ và đáp ứng yêu cầu lưu trữ dữ liệu trong nước |

### G.9 Tận dụng từ PNTicket

| Có sẵn | Dùng lại cho SaaS | Mức sửa |
|---|---|---|
| NestJS API, migration runner, Postgres | Lõi Core API | Thêm `tenant_id` + RLS cho mọi bảng (**lớn**: hiện đang thiết kế theo `operator_id`, cần đánh giá xem `operator` có thể trở thành `tenant` không) |
| Auth, RBAC, TOTP, audit | Giữ nguyên | Nhỏ |
| Payments (giữ chỗ, đối soát, idempotency) | Module Payments chung | Vừa: tách logic riêng của đặt vé ra |
| Dashboard Next.js (bảng, báo cáo, glass UI) | Portal/CMS | Vừa |
| Mini App React + zmp-sdk, theme màu thương hiệu | Runtime | Lớn: chuyển từ màn hình cố định sang render theo schema |
| `deploy-zalo.sh`, CI/CD GitHub Actions + Railway | Pipeline deploy | Vừa |

**Khuyến nghị.** Tạo **repo mới** cho SaaS và trích các module dùng chung thành package nội bộ (`@platform/auth`, `@platform/payments`). Không biến repo PNTicket thành SaaS ngay, để không làm hỏng sản phẩm đang chạy production. PNTicket sẽ là **tenant đầu tiên/ngành dọc "Vận tải"** khi nền tảng ổn định.
