# 05 — API

> **Đọc file này khi:** viết, sửa hoặc gọi một endpoint của `saas-api`, hoặc một route BFF của Portal.
> **Nguồn sự thật cho:** quy ước route, header, shape lỗi, bảng mã lỗi, từng route kèm vai trò được gọi, guard, payload chính.
> **Không chứa:** luật nghiệp vụ đằng sau route (xem [`02-rules.md`](02-rules.md), mã `BR-xxx`), bảng và cột (xem [`03-data-model.md`](03-data-model.md)), đường đi của request qua các lớp (xem [`04-architecture.md`](04-architecture.md) mục 3).

Bảng route **sinh từ decorator** `@Controller`, `@Get|Post|Put|Delete`, `@MerchantRoles`, `@BuilderWrite`, `@VerifiedEmail`, `PlatformAdminGuard` trong `../saas-api/src` ngày 08/12/2026: **95 route**. Thêm hoặc đổi route thì sinh lại bảng, không sửa tay từng dòng. Schema Zod của payload nằm ở `@saas/schema` (`../saas-shared/schema/src/`). Chưa có `openapi.yaml` (để sau pilot, [`09-sau-pilot.md`](09-sau-pilot.md)).

---

## 1. Quy ước

| Mục | Quy ước |
|---|---|
| Gốc | `http://localhost:4100` khi chạy local; production sau Caddy |
| Nhóm | `/v1/auth/*` đăng nhập · `/v1/manage/*` chủ shop · `/v1/public/*` Mini App và webhook · `/v1/platform/*` quản trị nền tảng · `/health/*` |
| Xác thực | `Authorization: Bearer <accessToken>` (JWT 15 phút). Trình duyệt **không** gọi thẳng: Portal gọi `/api/proxy/<đường dẫn>` của BFF, token nằm trong cookie HttpOnly (BR-004) |
| Chọn shop | `x-merchant-id: <merchantId>` trên mọi route `/v1/manage/*` có vai trò. Thiếu thì `400 MERCHANT_REQUIRED` |
| Public | `?merchantId=<uuid>` trên mọi route công khai của shop. Chỉ trả dữ liệu của shop `active` |
| Định dạng | JSON, trường `camelCase`. Ảnh tải lên gửi **thân request là file**, `Content-Type: image/jpeg|png|webp` |
| Thành công | Trả thẳng dữ liệu, **không bọc** `{data}` (lệch khung có chủ đích, ADR-002). Tạo mới trả `201` hoặc `200` theo route |
| Danh sách | Phân trang bằng con trỏ `?before=<id>` (uuid v7 tăng theo thời gian); trả tối đa một trang, hết thì mảng rỗng |
| Gửi trùng | Đặt đơn, đặt lịch gửi `clientRef` (uuid do thiết bị tạo): gửi lại cùng mã trả lại bản đã tạo, không tạo thêm |
| Ghi đè | Bản nháp gửi kèm `revision`; đổi giờ lịch gửi `previousStartsAt`. Lệch thì `409` |
| Tiền | Số nguyên VND. Credit là số nguyên (1 Credit = 1.000đ) |
| Giờ | ISO 8601 có múi giờ khi trả; ngày `YYYY-MM-DD` và giờ `HH:mm` theo giờ Việt Nam khi gửi (BR-052) |
| Body tối đa | JSON 512 KB; ảnh 3 MB |
| CORS | Chỉ origin trong `CORS_ORIGINS`; không gửi cookie |

## 2. Lỗi

Mọi lỗi có dạng (`../saas-api/src/common/errors.ts`):

```json
{ "code": "INVALID_INPUT", "message": "Câu tiếng Việt cho người dùng", "issues": [{ "path": "items.0.quantity", "message": "…" }] }
```

- `message` viết để hiện thẳng cho người dùng. Client hiện `message`, rẽ nhánh theo `code`.
- `issues` chỉ có với lỗi validate (Zod, thông báo tiếng Việt ở `common/zod-vi.ts`) và lỗi App Config.
- `429` kèm header `Retry-After` (giây).

### 2.1 Bảng mã lỗi

| HTTP | Mã | Khi nào | Luật |
|---|---|---|---|
| 400 | `INVALID_INPUT` | dữ liệu sai schema; số mới trùng số cũ khi sửa hóa đơn | — |
| 400 | `MERCHANT_REQUIRED` | thiếu `x-merchant-id` | — |
| 400 | `INVALID_TOKEN` | mã trong link đặt lại / xác minh / lời mời sai, hết hạn, đã dùng | BR-006, BR-007, BR-071 |
| 400 | `INVALID_OTP` | bật, tắt 2FA hoặc tạo mã khôi phục với mã sai | BR-070 |
| 400 | `TWO_FACTOR_NOT_STARTED` | gọi `2fa/enable` khi chưa `setup` | BR-070 |
| 400 | `WRONG_PASSWORD` | nhập lại mật khẩu sai (cài tài khoản nhận tiền, thao tác quản trị) | BR-005, BR-066 |
| 400 | `MAIL_FAILED` | thư thử của shop gửi không được (SMTP của shop sai) | BR-016 |
| 401 | `UNAUTHENTICATED` | thiếu hoặc sai access token; webhook sai khóa | — |
| 401 | `INVALID_CREDENTIALS` | sai email/mật khẩu, hoặc đang bị khóa (không nói rõ cái nào) | BR-003 |
| 401 | `INVALID_SESSION` | refresh token không hợp lệ hoặc hết hạn | BR-002 |
| 401 | `REFRESH_REUSED` | refresh token cũ bị dùng lại → thu hồi cả family | BR-002 |
| 401 | `OTP_REQUIRED` | mật khẩu đúng, tài khoản bật 2FA, chưa gửi mã | BR-070 |
| 401 | `INVALID_OTP` | đăng nhập với mã 2FA hoặc mã khôi phục sai | BR-070 |
| 401 | `PREVIEW_EXPIRED` | mã xem trước sai hoặc quá 30 phút | BR-036 |
| 402 | `PLAN_EXPIRED` | gói hết hạn, route có `BuilderWrite` | BR-062 |
| 402 | `INSUFFICIENT_CREDIT` | ví không đủ Credit mua tiện ích | BR-061 |
| 403 | `FORBIDDEN` | vai trò không được làm | BR-001 |
| 403 | `NOT_A_MEMBER` | không thuộc shop trong `x-merchant-id` | BR-001 |
| 403 | `MERCHANT_SUSPENDED` | shop bị tạm ngưng | BR-009 |
| 403 | `EMAIL_NOT_VERIFIED` | xuất bản, rollback khi chưa xác minh email | BR-006 |
| 403 | `INVITE_EMAIL_MISMATCH` | nhận lời mời bằng tài khoản có email khác | BR-071 |
| 403 | `NOT_PLATFORM_ADMIN` | gọi `/v1/platform/*` khi không phải quản trị | BR-066 |
| 404 | `NOT_FOUND` | không có, hoặc thuộc shop khác (không phân biệt) | BR-050 |
| 404 | `INVITE_NOT_FOUND` | thu hồi lời mời không còn ở trạng thái chờ | BR-071 |
| 404 | `MEMBER_NOT_FOUND` | người dùng không thuộc shop | BR-072 |
| 404 | `ADDON_NOT_FOUND` | tiện ích không có hoặc ngừng bán | BR-061 |
| 404 | `WALLET_NOT_FOUND` | không ví nào có mã nạp đó | BR-066 |
| 409 | `EMAIL_TAKEN` | email đã có tài khoản | BR-008 |
| 409 | `ALREADY_MEMBER` | mời email đã là thành viên | BR-071 |
| 409 | `LAST_OWNER` | hạ vai trò hoặc gỡ chủ cuối cùng | BR-072 |
| 409 | `TWO_FACTOR_ALREADY_ENABLED` | gọi `2fa/setup` khi đã bật | BR-070 |
| 409 | `TWO_FACTOR_NOT_ENABLED` | tắt 2FA hoặc tạo mã khôi phục khi chưa bật | BR-070 |
| 409 | `REVISION_CONFLICT` | bản nháp đã bị lưu bởi người khác | BR-035 |
| 409 | `CATEGORY_IN_USE` | xóa danh mục còn danh mục con hoặc sản phẩm | BR-039 |
| 409 | `MEDIA_IN_USE` | xóa ảnh đang được dùng | BR-033 |
| 409 | `ITEM_UNAVAILABLE` | sản phẩm hoặc biến thể không còn bán | BR-010 |
| 409 | `PRICE_CHANGED` | `expectedTotal` lệch tổng máy chủ tính | BR-010 |
| 409 | `PAYMENT_UNAVAILABLE` | chọn chuyển khoản khi shop chưa cài tài khoản | BR-012 |
| 409 | `INVALID_TRANSITION` | đổi trạng thái đơn, lịch không theo sơ đồ | BR-011, BR-027 |
| 409 | `SLOT_TAKEN` | giờ vừa hết chỗ, hoặc nhân viên đã có lịch | BR-025 |
| 409 | `BOOKING_UNAVAILABLE` | shop chưa bật đặt lịch online | BR-020 |
| 409 | `SERVICE_UNAVAILABLE` | dịch vụ không còn nhận đặt | BR-021 |
| 409 | `BOOKING_CLOSED` | đổi giờ lịch đã xong, vắng, hủy | BR-023 |
| 409 | `BOOKING_CHANGED` | `previousStartsAt` lệch: lịch vừa bị người khác đổi | BR-023 |
| 409 | `TOO_EARLY` | đánh dấu xong hoặc vắng trước giờ hẹn | BR-027 |
| 409 | `ALREADY_HANDLED` | giao dịch nạp đã được xử lý | BR-066 |
| 409 | `ALREADY_ISSUED` | hóa đơn đã ghi số | BR-064 |
| 409 | `NOT_ISSUED` | sửa hóa đơn chưa ghi số | BR-064 |
| 409 | `INVOICE_NO_TAKEN` | ký hiệu + số hóa đơn đã dùng | BR-064 |
| 413 | `FILE_TOO_LARGE` | ảnh quá 3 MB | BR-033 |
| 413 | `QUOTA_EXCEEDED` | hết dung lượng ảnh của gói | BR-060 |
| 422 | `NOT_PUBLISHABLE` | App Config có khối runtime chưa hỗ trợ, hoặc sai luật | BR-035, BR-037 |
| 422 | `LIMIT_REACHED` | vượt số mục tối đa của gói (sản phẩm, chi nhánh…) | BR-060 |
| 422 | `SHOP_LIMIT` | đã làm OWNER của 10 shop | BR-008 |
| 422 | `INVITE_LIMIT` | shop đã có 20 lời mời đang chờ | BR-071 |
| 422 | `AMOUNT_TOO_SMALL` | gán giao dịch dưới 1.000đ | BR-063 |
| 429 | `TOO_MANY_REQUESTS` | vượt giới hạn tần suất theo IP | BR-054 |
| 429 | `TOO_MANY_ORDERS` | quá 5 đơn/giờ/SĐT | BR-014 |
| 429 | `TOO_MANY_BOOKINGS` | SĐT đã có 3 lịch sắp tới | BR-026 |
| 502 | `MAIL_FAILED` | thư tài khoản (đặt lại, xác minh, lời mời) gửi lỗi | BR-007, BR-071 |
| 503 | `MAIL_UNAVAILABLE` | máy chủ chưa cài SMTP nền tảng | BR-007 |

Thêm mã lỗi mới: thêm dòng vào bảng này cùng lúc với mã.

---

## 3. Đăng nhập — `/v1/auth/*` (15)

| Method | Đường dẫn | Ai gọi | Guard |
|---|---|---|---|
| POST | `/v1/auth/register` | Công khai | — |
| POST | `/v1/auth/login` | Công khai | — |
| POST | `/v1/auth/refresh` | Công khai | — |
| POST | `/v1/auth/logout` | Đã đăng nhập | — |
| GET | `/v1/auth/me` | Đã đăng nhập | — |
| POST | `/v1/auth/password/forgot` | Công khai | — |
| POST | `/v1/auth/password/reset` | Công khai | — |
| POST | `/v1/auth/email/verify` | Công khai | — |
| POST | `/v1/auth/email/resend` | Đã đăng nhập | — |
| POST | `/v1/auth/2fa/setup` | Đã đăng nhập | — |
| POST | `/v1/auth/2fa/enable` | Đã đăng nhập | — |
| POST | `/v1/auth/2fa/disable` | Đã đăng nhập | — |
| POST | `/v1/auth/2fa/recovery-codes` | Đã đăng nhập | — |
| POST | `/v1/auth/invites/preview` | Công khai | — |
| POST | `/v1/auth/invites/accept` | Đã đăng nhập | — |

| Route | Gửi | Nhận |
|---|---|---|
| `register` | `email`, `password` (10–128), `name`, và **đúng một** trong hai: `shopName` (+ `templateSlug?`) hoặc `inviteToken` | `{ user, merchants: [{ id, name, role, appId }], accessToken, refreshToken, expiresIn }` — tạo tài khoản, shop (OWNER), Mini App, bản nháp; gửi thư xác minh. Có `inviteToken` thì không tạo shop, vào shop mời với vai trò trong lời mời (BR-071) |
| `login` | `email`, `password`, `otp?` (6 số hoặc mã khôi phục) | như `register`. Đã bật 2FA mà thiếu `otp` → `401 OTP_REQUIRED`; sai → `401 INVALID_OTP` (BR-070) |
| `refresh` | `refreshToken` | cặp token mới (xoay vòng) |
| `logout` | — | `204`, thu hồi phiên |
| `me` | — | `{ user: { id, email, name, emailVerified, twoFactorEnabled, isPlatformAdmin }, merchants }` |
| `password/forgot` | `email` | luôn `202`, không tiết lộ email có tồn tại |
| `password/reset` | `token`, `password` | đặt mật khẩu mới, thu hồi mọi phiên |
| `email/verify` | `token` | đánh dấu đã xác minh |
| `email/resend` | — | gửi lại thư xác minh |
| `2fa/setup` | — | `{ secret, otpauthUri }`, khóa tạm chờ xác nhận. Đã bật thì `409 TWO_FACTOR_ALREADY_ENABLED` |
| `2fa/enable` | `password`, `code` | `{ enabled: true, recoveryCodes }` (8 mã, hiện một lần); thu hồi phiên khác. Chưa gọi `setup` → `400 TWO_FACTOR_NOT_STARTED`; mã sai → `400 INVALID_OTP` |
| `2fa/disable` | `password`, `code` | `{ enabled: false }`. Chưa bật → `409 TWO_FACTOR_NOT_ENABLED`; sai mật khẩu → `400 WRONG_PASSWORD`; mã sai → `400 INVALID_OTP` |
| `2fa/recovery-codes` | `password`, `code` | `{ recoveryCodes }` mới, bộ cũ hết hiệu lực |
| `invites/preview` | `token` | `{ shopName, email, role, hasAccount }`; mã sai, hết hạn, đã dùng, đã thu hồi → `400 INVALID_TOKEN` |
| `invites/accept` | `token` | `{ id, name, role, appId }` của shop vừa vào; email tài khoản khác email mời → `403 INVITE_EMAIL_MISMATCH` |

Luật: BR-002…BR-008, BR-070, BR-071. Giới hạn tần suất: BR-054.

```bash
curl -s -X POST localhost:4100/v1/auth/login -H 'content-type: application/json' \
  -d '{"email":"chu@example.com","password":"<mật khẩu>"}'
```

---

## 4. Quản lý — `/v1/manage/*` (53)

Mọi route cần `Authorization` và `x-merchant-id`, trừ `POST /v1/manage/shops`.

### 4.1 Giao diện — `apps`
| Method | Đường dẫn | Ai gọi | Guard |
|---|---|---|---|
| GET | `/v1/manage/apps/:appId/draft` | Mọi vai trò | — |
| PUT | `/v1/manage/apps/:appId/draft` | OWNER, ADMIN | BuilderWrite |
| POST | `/v1/manage/apps/:appId/releases` | OWNER, ADMIN | BuilderWrite, VerifiedEmail |
| GET | `/v1/manage/apps/:appId/releases` | Mọi vai trò | — |
| GET | `/v1/manage/apps/:appId/releases/:version` | Mọi vai trò | — |
| POST | `/v1/manage/apps/:appId/preview-token` | OWNER, ADMIN | — |
| POST | `/v1/manage/apps/:appId/releases/:version/rollback` | OWNER, ADMIN | BuilderWrite, VerifiedEmail |

- `GET .../draft` trả bản nháp kèm `revision`. `PUT .../draft` gửi `{ revision, config }` → revision mới; lệch → `409 REVISION_CONFLICT`; config sai → `400 INVALID_INPUT` kèm `issues`.
- `POST .../releases` chụp bản nháp thành bản phát hành mới. `GET .../releases` liệt kê; `GET .../releases/:version` xem một bản.
- `POST .../releases/:version/rollback` trỏ bản đang chạy về `version` (BR-037).
- `POST .../preview-token` → `{ token, expiresAt }` (30 phút), dùng với `miniapp-launch?preview=`.

### 4.2 Nội dung, ảnh, CSV — `content`
| Method | Đường dẫn | Ai gọi | Guard |
|---|---|---|---|
| GET | `/v1/manage/content/:kind` | Mọi vai trò | — |
| POST | `/v1/manage/content/:kind` | OWNER, ADMIN | BuilderWrite |
| PUT | `/v1/manage/content/:kind/:id` | OWNER, ADMIN | BuilderWrite |
| DELETE | `/v1/manage/content/:kind/:id` | OWNER, ADMIN | BuilderWrite |
| GET | `/v1/manage/media` | Mọi vai trò | — |
| POST | `/v1/manage/media` | OWNER, ADMIN | BuilderWrite |
| DELETE | `/v1/manage/media/:mediaId` | OWNER, ADMIN | BuilderWrite |
| POST | `/v1/manage/media/cleanup` | OWNER, ADMIN | BuilderWrite |
| GET | `/v1/manage/products/export` | Mọi vai trò | — |
| POST | `/v1/manage/products/import` | OWNER, ADMIN | BuilderWrite |

- `:kind` ∈ `banner | service | promotion | post | category | product | branch`. Body (`ContentInput`): `title`, `data` (trường riêng theo loại), `imageId?`, `parentId?` (danh mục, sản phẩm), `sortOrder?`, `visible?`. Sản phẩm: `data.gallery` (≤ 5 id ảnh), `data.variants` (≤ 20).
- `POST /media`: thân là file ảnh → `{ id, url }`. `POST /media/cleanup?dryRun=false` xóa ảnh không còn dùng (mặc định chỉ liệt kê).
- `GET /products/export` → CSV 9 cột. `POST /products/import` gửi JSON `{ csv, apply }`: `apply: false` (mặc định) chỉ kiểm và báo lỗi từng dòng; `apply: true` ghi thật tối đa 500 dòng, **tất cả hoặc không** (BR-038). File mẫu: [`mau/san-pham.csv`](mau/san-pham.csv).
- Luật: BR-030…BR-034, BR-038, BR-039.

### 4.3 Đơn hàng — `orders`
| Method | Đường dẫn | Ai gọi | Guard |
|---|---|---|---|
| GET | `/v1/manage/orders` | Mọi vai trò | — |
| GET | `/v1/manage/orders/summary` | Mọi vai trò | — |
| PUT | `/v1/manage/orders/:id/status` | Mọi vai trò | — |

- `GET /orders?status=&before=` danh sách; `GET /orders/summary` đếm theo trạng thái (dùng cho chuông báo đơn mới).
- `PUT /orders/:id/status` gửi `{ status }`. Sơ đồ chuyển: BR-011.

### 4.4 Thanh toán — `payments`
| Method | Đường dẫn | Ai gọi | Guard |
|---|---|---|---|
| GET | `/v1/manage/payments/account` | OWNER, ADMIN | — |
| PUT | `/v1/manage/payments/account` | OWNER | — |
| POST | `/v1/manage/payments/account/webhook-key` | OWNER | — |
| GET | `/v1/manage/payments/transactions` | Mọi vai trò | — |

- `PUT /payments/account` (`PaymentAccountInput`): `bankCode`, `accountNumber`, `accountName`, **`password`** (nhập lại mật khẩu, BR-005).
- `POST /payments/account/webhook-key` tạo khóa mới, **trả khóa gốc một lần** để dán vào SePay; DB chỉ giữ băm.
- `GET /payments/transactions?before=` giao dịch tiền vào, kèm `review` nếu không khớp (BR-013).

### 4.5 Đặt lịch — `bookings`
| Method | Đường dẫn | Ai gọi | Guard |
|---|---|---|---|
| GET | `/v1/manage/bookings` | Mọi vai trò | — |
| POST | `/v1/manage/bookings` | Mọi vai trò | — |
| GET | `/v1/manage/bookings/summary` | Mọi vai trò | — |
| GET | `/v1/manage/bookings/settings` | Mọi vai trò | — |
| PUT | `/v1/manage/bookings/settings` | OWNER, ADMIN | — |
| PUT | `/v1/manage/bookings/:id/time` | Mọi vai trò | — |
| PUT | `/v1/manage/bookings/:id/status` | Mọi vai trò | — |

- `PUT /bookings/settings` (`BookingSettingsInput`): `enabled`, `openDays` (0 = Chủ nhật), `openTime`, `closeTime`, `stepMinutes` (15/30/60), `leadMinutes`, `maxDaysAhead`, `capacity`, `reminderMinutes`, `staff[]`.
- `POST /bookings` (`ShopBookingInput`): shop tự thêm lịch; SĐT không bắt buộc (BR-022).
- `PUT /bookings/:id/time` (`RescheduleInput`): `date`, `time`, `staffId?`, `previousStartsAt` (BR-023).
- `PUT /bookings/:id/status` gửi `{ status }` (BR-027).

### 4.6 Thông báo — `alerts`
| Method | Đường dẫn | Ai gọi | Guard |
|---|---|---|---|
| GET | `/v1/manage/alerts` | OWNER, ADMIN | — |
| GET | `/v1/manage/alerts/history` | Mọi vai trò của shop | — |
| PUT | `/v1/manage/alerts` | OWNER | — |
| POST | `/v1/manage/alerts/test` | OWNER | — |

- `PUT /alerts` (`AlertSettingsInput`): `enabled`, `smtpHost`, `smtpPort` (465/587), `smtpUser`, `smtpPassword?` (bỏ trống = giữ mật khẩu cũ), `fromName?`, `recipients` (1–5), `onNewOrder`, `onPaid`, `onBooking`. `GET` không bao giờ trả mật khẩu.
- `POST /alerts/test` gửi thư thử ngay.
- `GET /alerts/history` trả `{ items: [{ id, kind, entityId, code, status, at }] }` cho shop trong `x-merchant-id`. Lịch sử gồm tối đa 50 đơn hàng và lịch hẹn online được tạo trong 7 ngày qua, sắp mới nhất trước. `kind` là `order` hoặc `booking`. `entityId` là UUID bản ghi, `id` có dạng `<kind>:<entityId>`, `at` là thời điểm tạo ISO UTC và `status` là trạng thái hiện tại. API trả `{ items: [] }` khi shop chưa có mục phù hợp. Trạng thái đã đọc chưa được lưu qua API.

### 4.7 Shop, mẫu, hồ sơ, bắt đầu — `templates`, `profile`, `setup`
| Method | Đường dẫn | Ai gọi | Guard |
|---|---|---|---|
| POST | `/v1/manage/shops` | Đã đăng nhập | — |
| GET | `/v1/manage/sample-images` | Mọi vai trò | — |
| POST | `/v1/manage/sample-images` | OWNER, ADMIN | BuilderWrite |
| GET | `/v1/manage/profile` | Mọi vai trò | — |
| PUT | `/v1/manage/profile` | OWNER, ADMIN | BuilderWrite |
| GET | `/v1/manage/setup` | OWNER, ADMIN | — |
| PUT | `/v1/manage/setup` | OWNER, ADMIN | — |

- `POST /shops` (`NewShopInput`): `shopName`, `templateSlug` → shop mới, người gọi là OWNER (BR-008, BR-040). Không cần `x-merchant-id`.
- `GET|POST /sample-images`: đổi ảnh mẫu còn trong shop sang ảnh của shop (BR-042).
- `PUT /profile` (`ShopProfile`): thông tin giới thiệu, logo, liên hệ (BR-034).
- `GET /setup` → các bước bắt đầu và trạng thái; `PUT /setup` gửi `{ hidden }` (BR-041).

### 4.8 Gói, tiện ích, ví, hóa đơn — `entitlements`, `wallet`
| Method | Đường dẫn | Ai gọi | Guard |
|---|---|---|---|
| GET | `/v1/manage/addons` | Mọi vai trò | — |
| POST | `/v1/manage/addons/:key/claim` | OWNER, ADMIN | — |
| GET | `/v1/manage/entitlements/summary` | Mọi vai trò | — |
| GET | `/v1/manage/wallet` | OWNER, ADMIN | — |
| GET | `/v1/manage/billing` | OWNER, ADMIN | — |
| PUT | `/v1/manage/billing` | OWNER, ADMIN | — |

- `GET /entitlements/summary` → gói, hạn dùng, từng hạn mức: giới hạn, đã dùng, quyền lợi cộng thêm (BR-060).
- `POST /addons/:key/claim` trừ Credit, cấp tiện ích 12 tháng (BR-061).
- `GET /wallet` → `balance`, `creditVnd`, `topupCode`, `emailVerified`, thông tin chuyển khoản nạp, sổ cái gần nhất. **Chưa xác minh email thì `topupCode` là `null`**, không nạp được (BR-063).
- `GET /billing` → `{ profile, invoices }`; `PUT /billing` lưu thông tin xuất hóa đơn (BR-064).
### 4.9 Thành viên — `members`
| Method | Đường dẫn | Ai gọi | Guard |
|---|---|---|---|
| GET | `/v1/manage/members` | OWNER, ADMIN | — |
| GET | `/v1/manage/members/events` | OWNER, ADMIN | — |
| POST | `/v1/manage/members/invites` | OWNER, ADMIN | — |
| DELETE | `/v1/manage/members/invites/:id` | OWNER, ADMIN | — |
| PUT | `/v1/manage/members/:userId` | OWNER | — |
| DELETE | `/v1/manage/members/:userId` | Mọi vai trò | — |

- `GET /members` → `{ members: [{ userId, name, email, role, twoFactorEnabled, joinedAt }], invites: [{ id, email, role, expiresAt, createdAt }] }` (chỉ lời mời còn hạn).
- `GET /members/events` → 50 dòng nhật ký bảo mật mới nhất của shop (BR-072).
- `POST /members/invites` gửi `{ email, role }`. ADMIN chỉ mời STAFF. Trả `{ id, email, role, expiresAt }`. Lỗi: `409 ALREADY_MEMBER`, `422 INVITE_LIMIT`, `502 MAIL_FAILED`, `503 MAIL_UNAVAILABLE` (BR-071). `DELETE /members/invites/:id` → `{ ok: true }`; không còn lời mời chờ → `404 INVITE_NOT_FOUND`.
- `PUT /members/:userId` gửi `{ role }`; `DELETE /members/:userId` gỡ thành viên hoặc tự rời shop. ADMIN chỉ gỡ STAFF; STAFF chỉ tự rời. Hạ hoặc gỡ chủ cuối cùng → `409 LAST_OWNER` (BR-072).

---

## 5. Công khai — `/v1/public/*` (17)

Không cần token. Mọi route của shop cần `?merchantId=`. Giới hạn: 1200 yêu cầu/phút/IP chung, cộng giới hạn riêng cho đặt đơn, đặt lịch (BR-054).

| Method | Đường dẫn | Ai gọi | Guard |
|---|---|---|---|
| GET | `/v1/public/miniapp-launch` | Công khai | — |
| GET | `/v1/public/content` | Công khai | — |
| GET | `/v1/public/posts/:id` | Công khai | — |
| GET | `/v1/public/products/:id` | Công khai | — |
| GET | `/v1/public/media/:merchantId/:mediaId` | Công khai | — |
| POST | `/v1/public/orders` | Công khai | — |
| GET | `/v1/public/orders/:clientRef` | Công khai | — |
| GET | `/v1/public/payment-options` | Công khai | — |
| POST | `/v1/public/webhooks/sepay` | Công khai | — |
| GET | `/v1/public/booking-options` | Công khai | — |
| GET | `/v1/public/booking-slots` | Công khai | — |
| POST | `/v1/public/bookings` | Công khai | — |
| GET | `/v1/public/bookings/:clientRef` | Công khai | — |
| GET | `/v1/public/templates` | Công khai | — |
| GET | `/v1/public/templates/:slug` | Công khai | — |
| GET | `/v1/public/templates/:slug/images/:n` | Công khai | — |
| POST | `/v1/public/webhooks/sepay-platform` | Công khai | — |

- `miniapp-launch` → `{ merchant: { id, name }, app: { id, releaseVersion }, runtimeVersion, config }` của bản phát hành; chưa xuất bản → `404`. `&preview=<mã>` trả bản nháp với `releaseVersion: 0`, `preview: true` (BR-036).
- `content` → nội dung đang hiện của shop theo loại; `products/:id`, `posts/:id` chi tiết.
- `media/:merchantId/:mediaId` trả file ảnh.
- `POST orders` (`OrderInput`): `clientRef`, `items[{ productId, variantId?, quantity }]`, `customer { name, phone, address }`, `note?`, `expectedTotal`, `paymentMethod?` (`cod` | `bank`). Chuyển khoản: trả kèm thông tin VietQR, nội dung là mã đơn bỏ gạch nối (`DH7K3D2Q`). `GET orders/:clientRef` xem lại.
- `payment-options` → shop có nhận chuyển khoản không.
- `booking-options` → dịch vụ, nhân viên, cài đặt; `booking-slots?serviceId=&date=&staffId=` → giờ trống; `POST bookings` (`BookingInput`): `clientRef`, `serviceId`, `date`, `time`, `staffId?`, `customer { name, phone }`, `note?`.
- `templates[/:slug[/images/:n]]` → Kho mẫu cho trang đăng ký và Portal.
- **Webhook SePay:**
  - `POST webhooks/sepay?merchantId=…`: header `Authorization: Apikey <khóa của shop>` (BR-013).
  - `POST webhooks/sepay-platform`: khóa của nền tảng, kiểm trong DB (BR-063).
  - Trả `200` cả khi trùng hoặc không khớp, để SePay không gửi lại.

---

## 6. Quản trị nền tảng — `/v1/platform/*` (8)

| Method | Đường dẫn | Ai gọi | Guard |
|---|---|---|---|
| GET | `/v1/platform/topups` | Quản trị nền tảng | — |
| GET | `/v1/platform/wallets/:code` | Quản trị nền tảng | — |
| POST | `/v1/platform/topups/:id/assign` | Quản trị nền tảng | — |
| GET | `/v1/platform/invoices` | Quản trị nền tảng | — |
| GET | `/v1/platform/invoices/summary` | Quản trị nền tảng | — |
| POST | `/v1/platform/invoices/:id/revise` | Quản trị nền tảng | — |
| POST | `/v1/platform/invoices/:id/issue` | Quản trị nền tảng | — |
| POST | `/v1/platform/topups/:id/close` | Quản trị nền tảng | — |

- Thao tác ghi (`assign`, `close`, `issue`, `revise`) gửi kèm **`password`** và ghi chú; sai mật khẩu → `400 WRONG_PASSWORD` (BR-066).
- `assign`: `{ code: "NAP…", note, password }`. `close`: `{ resolution: "REFUNDED" | "IGNORED", note, password }`.
- `issue`: `{ series, no, issuedOn, password }`. `revise`: `{ action: "REPLACED" | "CORRECTED", series, no, issuedOn, reason, password }`.
- `wallets/:code` tra shop theo mã nạp trước khi gán.

## 7. Sức khỏe (2)

| Method | Đường dẫn | Ai gọi | Guard |
|---|---|---|---|
| GET | `/health/live` | Công khai | — |
| GET | `/health/ready` | Công khai | — |

`live` → `{ ok: true }` khi tiến trình sống. `ready` kiểm được kết nối DB; dùng cho healthcheck của Docker.

---

## 8. BFF của Portal

| Route | Làm gì |
|---|---|
| `POST /api/auth/login`, `/api/auth/register` | gọi API, ghi cookie `saas_at`, `saas_rt`, trả thông tin người dùng (không trả token) |
| `POST /api/auth/logout` | thu hồi phiên ở API, xóa cookie |
| `/api/auth/<action khác>` | chuyển tiếp tới `/v1/auth/<action>` |
| `* /api/proxy/<đường dẫn>` | gắn Bearer từ cookie, chuyển tiếp tới `API_URL/<đường dẫn>`, tự làm mới khi `401` |

Phương thức ghi bị từ chối nếu `Origin` khác `Host`. Chi tiết luồng: [`04-architecture.md`](04-architecture.md) mục 3.1.

## 9. Thêm endpoint mới

Xong khi:
- [ ] Route nằm trong `saas-api/src/<feature>/<feature>.controller.ts`; controller chỉ validate và gọi service (không import `DbService`).
- [ ] Có `@MerchantRoles(...)` đúng vai trò; route sửa giao diện hoặc nội dung có `@BuilderWrite()`.
- [ ] Input validate bằng schema trong `@saas/schema`, dùng chung cho Portal hoặc Mini App nếu cần.
- [ ] Lỗi dùng `ApiError` với mã có trong mục 2.1 (mã mới thì thêm dòng).
- [ ] Route công khai có giới hạn tần suất phù hợp (BR-054).
- [ ] Test integration, gồm chéo tenant nếu đụng dữ liệu shop.
- [ ] Sinh lại bảng route trong file này và cập nhật tổng số.
