# 03 — Mô hình dữ liệu

> **Đọc file này khi:** thêm hoặc sửa bảng, cột, policy RLS, quyền của role ứng dụng, hàm SECURITY DEFINER; viết truy vấn mới; viết test chéo tenant.
> **Nguồn sự thật cho:** bảng, cột, ràng buộc, RLS, quyền `saas_app`. **Bản gốc là migration** trong `../saas-api/src/db/migrations/` (001–024). File này lệch migration thì sửa file này.
> **Không chứa:** luật nghiệp vụ (xem [`02-rules.md`](02-rules.md)), route và payload (xem [`05-api.md`](05-api.md)), cách chạy migrate (xem [`07-runbook.md`](07-runbook.md)).

Sinh từ migration 001–024 ngày 08/12/2026. Thêm migration mới thì cập nhật bảng tương ứng và dòng này.

---

## 1. Nguyên tắc chung

1. **Một PostgreSQL cho mọi shop.** Bảng của shop có cột `merchant_id` và policy `merchant_isolation`:
   ```sql
   USING (merchant_id = current_merchant_id()) WITH CHECK (merchant_id = current_merchant_id())
   ```
   `current_merchant_id()` đọc `app.merchant_id` của transaction. Thiếu hoặc rỗng thì trả NULL, nên **không khớp hàng nào** (đóng mặc định). `DbService.withMerchant(id, fn)` đặt giá trị này bằng `set_config(..., true)` trong transaction.
2. **Role ứng dụng `saas_app`** là NOSUPERUSER, NOBYPASSRLS. API dừng khởi động nếu role đang dùng là superuser hoặc có BYPASSRLS. Migration chạy bằng `DATABASE_ADMIN_URL` (chủ bảng), không bằng `saas_app`.
3. **FK kép `(id, merchant_id)`.** Bảng con tham chiếu bảng cha bằng cả hai cột, nên một dòng không thể trỏ sang dữ liệu của shop khác dù có biết `id`. Bảng cha có `UNIQUE (id, merchant_id)` để làm đích cho FK kép.
4. **Quyền tối thiểu theo cột.** Nhiều bảng chỉ cấp `SELECT, INSERT` cộng `UPDATE (cột ...)`. Bảng không có quyền `DELETE` thì ứng dụng không xóa được, kể cả khi mã có lỗi.
5. **Chép lại dữ liệu lúc ghi.** Dòng đơn, lịch hẹn chép tên, giá, thời lượng tại lúc đặt. `product_id`, `service_id` **cố ý không có FK**, để sửa hoặc xóa sản phẩm không làm đổi đơn cũ.
6. **Tiền là `bigint` VND, không có số lẻ.** Credit cũng là số nguyên (1 Credit = 1.000đ, hàm `credit_vnd()`).
7. **Giờ lưu `timestamptz`.** Giờ mở cửa của shop lưu theo phút trong ngày, giờ Việt Nam.
8. **Bảng toàn cục** (không thuộc shop nào): `users`, `auth_sessions`, `account_tokens`, `recovery_codes`, `platform_*`, `addons`. Không bật RLS theo shop; chỉ tầng auth hoặc hàm SECURITY DEFINER đụng tới.

## 2. Sơ đồ quan hệ

```
users ──< merchant_members >── merchants ──┬── apps ──┬── app_drafts (1-1)
  │                                        │          └──< app_releases (bất biến)
  ├──< auth_sessions                       ├──< media
  ├──< account_tokens                      ├──< merchant_invites ; security_events
  └──< recovery_codes                      ├──< content_items ──(parent_id)── content_items
                                           ├──< orders ──< order_items
                                           │      └──< bank_transactions
                                           ├── payment_accounts (1-1)
                                           ├── alert_settings (1-1) ; alert_events (hàng đợi)
                                           ├── booking_settings (1-1) ; booking_staff ; bookings
                                           ├── merchant_plans / entitlements / addon_claims
                                           └── wallets ──< credit_ledger ; topups ; invoices ──< invoice_revisions
```

---

## 3. Lõi đa tenant (001)

### `merchants` — shop
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `id` | uuid | PK |
| `name` | text | 1–120 ký tự |
| `status` | text | `active` \| `suspended`, mặc định `active` |
| `plan_key` | text | FK `plans`, mặc định `free` (015) |
| `plan_expires_at` | timestamptz | NULL = không hết hạn. Hết hạn thì khóa mềm: app khách và đơn vẫn chạy, chỉ khóa sửa Builder, nội dung, ảnh (017, BR-062) |
| `created_at` | timestamptz | mặc định `now()` |

RLS: `merchant_isolation` (theo `id`) + `merchant_member_read` (002): đọc được tên các shop mà người dùng hiện tại là thành viên.
Quyền (015): `saas_app` chỉ INSERT `(id, name)` và UPDATE `(name)`. Ứng dụng **không tự đổi được** `status`, `plan_key`, `plan_expires_at`; các cột này chỉ đổi qua hàm SECURITY DEFINER của nền tảng.

### `apps` — Mini App của shop
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `id` | uuid | PK, `UNIQUE (id, merchant_id)` |
| `merchant_id` | uuid | FK `merchants` CASCADE |
| `kind` | text | `miniapp` \| `website` |
| `name` | text | 1–120 ký tự |
| `published_release_id` | uuid | FK kép `(published_release_id, id, merchant_id)` → `app_releases`, DEFERRABLE |
| `template_id` | text | mẫu dùng lúc tạo shop, `^[a-z0-9-]{1,40}$`, chỉ để thống kê (011) |
| `created_at` | timestamptz | |

- Mỗi shop **đúng một Mini App**: index `apps_one_miniapp_per_merchant` (unique theo `merchant_id` khi `kind = 'miniapp'`).
- `apps_member_read` (002): thành viên đọc được app của các shop mình thuộc (để liệt kê shop).
- Rollback chỉ đổi `published_release_id` sang bản cũ (BR-037).

### `app_drafts` — bản nháp giao diện (1-1 với app)
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `app_id` | uuid | PK; FK kép `(app_id, merchant_id)` → `apps` CASCADE |
| `merchant_id` | uuid | |
| `config` | jsonb | App Config (schema ở `@saas/schema`) |
| `revision` | integer | > 0, mặc định 1. Lệch khi lưu thì `409 REVISION_CONFLICT` |
| `updated_at` | timestamptz | |

### `app_releases` — bản phát hành (bất biến)
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `id` | uuid | PK; `UNIQUE (id, app_id, merchant_id)` |
| `app_id`, `merchant_id` | uuid | FK kép → `apps` CASCADE |
| `version` | integer | > 0, `UNIQUE (app_id, version)` |
| `config` | jsonb | bản chụp App Config lúc xuất bản |
| `runtime_version` | integer | phiên bản runtime lúc xuất bản (biến `RUNTIME_VERSION`) |
| `created_at` | timestamptz | |

Quyền: `saas_app` **không có UPDATE, DELETE** (bất biến).

## 4. Tài khoản và đăng nhập (002, 023, 024)

### `users` — bảng toàn cục, không RLS
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `id` | uuid | PK |
| `email` | text | đã `lower(btrim())`, 3–254 ký tự, unique |
| `name` | text | 1–120 ký tự |
| `password_hash` | text | scrypt |
| `failed_logins` | integer | mặc định 0 |
| `locked_until` | timestamptz | khóa tài khoản sau nhiều lần sai (BR-003) |
| `created_at` | timestamptz | |

Quyền: SELECT, INSERT, UPDATE (không DELETE).

### `merchant_members` — ai thuộc shop nào, vai trò gì
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `merchant_id` | uuid | FK `merchants` CASCADE |
| `user_id` | uuid | FK `users` CASCADE |
| `role` | text | `OWNER` \| `ADMIN` \| `STAFF` |
| `created_at` | timestamptz | |

PK `(merchant_id, user_id)`. RLS khác các bảng khác:
- `members_read`: đọc dòng của shop hiện tại **hoặc** dòng của chính mình (`user_id = current_user_id()`), để liệt kê "shop của tôi".
- `members_write` / `members_update` / `members_delete`: chỉ trong shop hiện tại.

`current_user_id()` đọc `app.user_id`, cùng cách với `current_merchant_id()`.

### `auth_sessions` — phiên đăng nhập, không RLS
| Cột | Kiểu | Ghi chú |
|-----|------|---------|
| `id` | uuid | PK |
| `user_id` | uuid | FK `users` CASCADE |
| `family_id` | uuid | chuỗi xoay vòng. Dùng lại token cũ thì thu hồi cả family (`REFRESH_REUSED`) |
| `refresh_hash` | text | SHA-256 của refresh token, không lưu token gốc |
| `expires_at` | timestamptz | 30 ngày |
| `revoked_at`, `replaced_by` | | thu hồi, token kế tiếp |
| `user_agent` | text | |

Quyền: SELECT, INSERT, UPDATE.

### `users.email_verified_at` và `account_tokens` (023)
`users.email_verified_at` (timestamptz): NULL = chưa xác minh email. Chưa xác minh thì không xuất bản, không rollback được (`EMAIL_NOT_VERIFIED`, BR-006).

`account_tokens` — mã một lần trong link email, bảng toàn cục, không RLS:
| Cột | Kiểu | Ghi chú |
|-----|------|---------|
| `id` | uuid | PK |
| `user_id` | uuid | FK `users` CASCADE |
| `kind` | text | `reset_password` (30 phút) \| `verify_email` (3 ngày) |
| `token_hash` | text | unique, chỉ lưu băm |
| `email` | text | email lúc gửi; đổi email thì mã cũ không còn khớp |
| `expires_at`, `used_at` | timestamptz | dùng một lần |

Quyền: SELECT, INSERT, UPDATE.

### 2FA: cột trên `users` và `recovery_codes` (024)
| Cột trên `users` | Kiểu | Ghi chú |
|-----|------|---------|
| `totp_secret_enc` | text | khóa TOTP đã bật, mã hóa `SecretBox` (HKDF `totp-secret-v1`) |
| `totp_pending_enc` | text | khóa vừa sinh ở `2fa/setup`, chờ xác nhận |
| `totp_enabled_at` | timestamptz | NULL = chưa bật. CHECK: đã bật thì phải có `totp_secret_enc` |
| `totp_last_step` | bigint | bước 30 giây của mã vừa dùng; mã cùng bước hoặc cũ hơn bị từ chối |

`recovery_codes` — bảng toàn cục, không RLS:
| Cột | Kiểu | Ghi chú |
|-----|------|---------|
| `id` | uuid | PK |
| `user_id` | uuid | FK `users` CASCADE |
| `code_hash` | text | SHA-256 của mã `xxxx-xxxx`; UNIQUE (`user_id`, `code_hash`) |
| `used_at` | timestamptz | dùng một lần |

Quyền: SELECT, INSERT, UPDATE, DELETE (tạo lại mã thì xóa bộ cũ).

### `merchant_invites` — lời mời vào shop (024), RLS `merchant_isolation`
| Cột | Kiểu | Ghi chú |
|-----|------|---------|
| `id` | uuid | PK, API tạo |
| `merchant_id` | uuid | FK `merchants` CASCADE |
| `email` | text | đã `lower(btrim())` |
| `role` | text | `OWNER` \| `ADMIN` \| `STAFF` |
| `token_hash` | text | unique, chỉ lưu băm |
| `invited_by`, `accepted_by` | uuid | FK `users` SET NULL |
| `expires_at` | timestamptz | tạo + 7 ngày |
| `accepted_at`, `revoked_at` | timestamptz | cả hai NULL = đang chờ |

- Index unique một phần (`merchant_id`, `email`) cho lời mời đang chờ: mỗi email chỉ có một lời mời chờ trong một shop.
- Người nhận chưa thuộc shop nên không qua được RLS. Tra lời mời theo mã bằng hàm `invite_by_token(hash)` (SECURITY DEFINER, chỉ trả đúng một lời mời khớp mã).
- Quyền: SELECT, INSERT, UPDATE.

### `security_events` — nhật ký bảo mật, chỉ thêm dòng (024)
| Cột | Kiểu | Ghi chú |
|-----|------|---------|
| `id` | uuid | PK |
| `user_id` | uuid | người làm; FK `users` SET NULL |
| `merchant_id` | uuid | NULL với việc của riêng tài khoản (2FA); FK `merchants` CASCADE |
| `action` | text | CHECK: `totp_enabled`, `totp_disabled`, `recovery_codes_regenerated`, `recovery_code_used`, `member_invited`, `invite_revoked`, `invite_accepted`, `member_role_changed`, `member_removed` |
| `target_user_id`, `target_email`, `role` | | người bị tác động và vai trò liên quan |
| `ip` | text | |

- RLS: đọc và ghi khi `merchant_id = current_merchant_id()`, hoặc `merchant_id IS NULL` và `user_id = current_user_id()`.
- Quyền: **chỉ SELECT, INSERT**. `saas_app` không sửa, không xóa được dòng nào.

## 5. Nội dung và ảnh (003, 004)

### `media` — ảnh tải lên
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `id` | uuid | PK, `UNIQUE (id, merchant_id)` |
| `merchant_id` | uuid | FK CASCADE |
| `content_type` | text | `image/jpeg` \| `image/png` \| `image/webp` |
| `size_bytes` | integer | > 0 (giới hạn 3 MB kiểm ở API) |
| `created_at` | timestamptz | |

File nằm ở `MEDIA_DIR/<merchant_id>/<id>`, không nằm trong DB. Quyền: SELECT, INSERT, DELETE (không UPDATE).

### `content_items` — mọi loại nội dung trong một bảng
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `id` | uuid | PK, `UNIQUE (id, merchant_id)` |
| `merchant_id` | uuid | FK CASCADE |
| `kind` | text | 7 loại: `banner`, `service`, `promotion`, `post` (003), `category`, `product` (004), `branch` (013) |
| `title` | text | 1–200 ký tự |
| `data` | jsonb | trường riêng theo `kind`, validate bằng Zod ở `@saas/schema` |
| `image_id` | uuid | FK kép → `media` (chỉ ảnh của chính shop). Không CASCADE: ảnh đang dùng thì `MEDIA_IN_USE` |
| `parent_id` | uuid | FK kép → `content_items`. Chỉ `category` (danh mục cha, tối đa 2 cấp) và `product` (danh mục chứa nó). Không CASCADE: danh mục còn con thì `CATEGORY_IN_USE` |
| `sort_order` | integer | mặc định 0 |
| `visible` | boolean | mặc định true |
| `created_at`, `updated_at` | timestamptz | |

Index `content_items_list_idx (merchant_id, kind, sort_order, created_at)`, `content_items_parent_idx (merchant_id, parent_id)`.

## 6. Đơn hàng và thanh toán (005, 006, 014)

### `orders`
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `id` | uuid | PK, `UNIQUE (id, merchant_id)` |
| `merchant_id` | uuid | FK CASCADE |
| `code` | text | `DH-` + 6 ký tự, `UNIQUE (merchant_id, code)` |
| `client_ref` | uuid | khóa chống gửi trùng, `UNIQUE (merchant_id, client_ref)` |
| `status` | text | `new` \| `confirmed` \| `shipping` \| `done` \| `cancelled` |
| `customer_name` | text | 1–80 |
| `customer_phone` | text | `^0[0-9]{9}$` |
| `customer_address` | text | 5–300 |
| `note` | text | ≤ 500 |
| `total` | bigint | ≥ 0, máy chủ tính |
| `payment_method` | text | `cod` \| `bank` (006) |
| `paid_amount` | bigint | 0 ≤ `paid_amount` ≤ `total` (006) |
| `paid_at` | timestamptz | (006) |
| `created_at`, `updated_at` | timestamptz | |

Index `orders_list_idx (merchant_id, id DESC)`, `orders_phone_idx (merchant_id, customer_phone, created_at)` (giới hạn đơn theo số điện thoại).
Quyền: SELECT, INSERT; UPDATE **chỉ** `status`, `updated_at`, `paid_amount`, `paid_at`. Không xóa được đơn.

### `order_items` — dòng đơn, chép tên và giá lúc đặt
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `order_id`, `merchant_id` | uuid | FK kép → `orders` CASCADE |
| `position` | smallint | PK `(order_id, position)` |
| `product_id` | uuid | **không FK** (cố ý) |
| `name`, `unit` | text | chép lúc đặt |
| `price` | bigint | ≥ 0 |
| `quantity` | smallint | 1–99 |
| `variant_id`, `variant` | uuid, text | biến thể lúc đặt (014). Cả hai cùng NULL hoặc cùng có; `variant` 1–40 ký tự. `variant_id` không FK vì biến thể nằm trong JSON sản phẩm |

Quyền: SELECT, INSERT.

### `payment_accounts` — tài khoản nhận tiền của shop (1-1)
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `merchant_id` | uuid | PK, FK CASCADE |
| `bank_code` | text | `^[A-Za-z0-9]{2,20}$` |
| `account_number` | text | `^[0-9A-Za-z]{4,30}$` |
| `account_name` | text | 1–120 |
| `webhook_key_hash` | text | chỉ lưu băm khóa webhook SePay |
| `updated_at` | timestamptz | |

Quyền: SELECT, INSERT, UPDATE.

### `bank_transactions` — tiền vào do SePay báo
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `id` | uuid | PK |
| `merchant_id` | uuid | FK CASCADE |
| `provider_txn_id` | text | `UNIQUE (merchant_id, account_number, provider_txn_id)`: mỗi giao dịch ghi đúng một lần |
| `account_number` | text | |
| `amount` | bigint | > 0 |
| `content` | text | nội dung chuyển khoản |
| `reference_code` | text | |
| `transaction_at` | timestamptz | giờ ngân hàng |
| `received_at` | timestamptz | giờ hệ thống nhận |
| `order_id` | uuid | FK kép → `orders`. NULL khi chưa khớp đơn |
| `review` | text | `UNMATCHED` \| `AMBIGUOUS` \| `OVERPAID` \| `ORDER_CLOSED` \| `OTHER_ACCOUNT` (BR-013) |

Quyền: SELECT, INSERT; UPDATE chỉ `order_id`, `review`. Không sửa số tiền, không xóa.

## 7. Thư báo (007, 008, 010)

### `alert_settings` — cấu hình gửi thư của shop (1-1)
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `merchant_id` | uuid | PK, FK CASCADE |
| `enabled` | boolean | |
| `smtp_host`, `smtp_user` | text | |
| `smtp_port` | integer | 465 \| 587 |
| `smtp_password_enc` | text | AES-256-GCM, khóa là `SECRET_KEY` của máy chủ. Không bao giờ trả về Client |
| `from_name` | text | |
| `recipients` | text[] | 1–5 địa chỉ |
| `on_new_order`, `on_paid`, `on_booking` | boolean | loại thư bật (`on_booking` thêm ở 008) |
| `last_sent_at`, `last_error` | | trạng thái lần gửi gần nhất |

Quyền: SELECT, INSERT, UPDATE.

### `alert_events` — hàng đợi thư (ghi cùng transaction với nghiệp vụ)
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `id` | uuid | PK |
| `merchant_id` | uuid | FK CASCADE |
| `type` | text | `order_new` \| `order_paid` \| `booking_new` \| `booking_reminder` |
| `order_id` / `booking_id` | uuid | đúng một trong hai khác NULL; FK kép CASCADE |
| `created_at` | timestamptz | |
| `due_at` | timestamptz | lúc cần gửi; thư nhắc lịch nằm ở tương lai |
| `attempts`, `next_attempt_at` | | thử lại 1, 2, 4, 8 phút, tối đa 5 lần (BR-016) |
| `processed_at`, `last_error` | | |

- Mỗi đơn mỗi loại một lần: `UNIQUE (merchant_id, order_id, type)`.
- Mỗi lịch mỗi loại **một thư còn chờ**: index `alert_events_booking_pending` (khi `processed_at IS NULL`). Đổi giờ lịch thì khép thư nhắc cũ và xếp thư mới.
- Quyền: SELECT, INSERT; UPDATE chỉ `attempts`, `next_attempt_at`, `processed_at`, `last_error`. Không xóa.
- Hàm `pending_alert_merchants(at, max_rows)` (SECURITY DEFINER): tác vụ nền lấy danh sách **mã shop** có thư đến hạn. Đọc nội dung thư sau đó vẫn phải qua `withMerchant` và chịu RLS.

## 8. Đặt lịch (008, 009, 010)

### `booking_settings` (1-1)
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `merchant_id` | uuid | PK, FK CASCADE |
| `enabled` | boolean | |
| `open_days` | smallint[] | 1–7 phần tử |
| `open_minute`, `close_minute` | smallint | phút trong ngày (giờ VN), `close_minute > open_minute` |
| `step_minutes` | smallint | 15 \| 30 \| 60 |
| `lead_minutes` | integer | 0–10080 (đặt trước tối thiểu) |
| `max_days_ahead` | smallint | 1–60 |
| `capacity` | smallint | 1–50 lịch cùng lúc |
| `reminder_minutes` | integer | 0–2880; 0 = không nhắc |

### `booking_staff` — nhân viên nhận lịch
`id` (PK, `UNIQUE (id, merchant_id)`), `merchant_id`, `name` (1–60), `active`, `position`. Quyền: SELECT, INSERT, UPDATE — **chỉ tắt, không xóa**.

### `bookings`
| Cột | Kiểu | Ràng buộc |
|-----|------|-----------|
| `id` | uuid | PK, `UNIQUE (id, merchant_id)` |
| `merchant_id` | uuid | FK CASCADE |
| `code` | text | `LH-` + 6 ký tự, unique theo shop |
| `client_ref` | uuid | unique theo shop |
| `status` | text | `new` \| `confirmed` \| `done` \| `no_show` \| `cancelled` |
| `source` | text | `online` \| `shop` (009). Lịch `online` bắt buộc có số điện thoại |
| `service_id` | uuid | **không FK** (cố ý) |
| `service_name`, `price`, `duration_min` | | chép lúc đặt; `duration_min` 5–1440 |
| `staff_id`, `staff_name` | | FK kép → `booking_staff` |
| `starts_at`, `ends_at` | timestamptz | `ends_at > starts_at` |
| `customer_name` | text | 1–80 |
| `customer_phone` | text | `^0[0-9]{9}$`, có thể NULL khi `source = 'shop'` |
| `note` | text | ≤ 500 |
| `rescheduled_at` | timestamptz | lần đổi giờ gần nhất (010) |

Index `bookings_time_idx (merchant_id, starts_at)`, `bookings_phone_idx (merchant_id, customer_phone, starts_at)`.
Quyền: SELECT, INSERT; UPDATE chỉ `status`, `updated_at`, `starts_at`, `ends_at`, `staff_id`, `staff_name`, `rescheduled_at`.

## 9. Cài đặt shop (012, 013)

| Bảng | Cột | Ghi chú |
|------|-----|---------|
| `setup_preferences` | `merchant_id` PK, `hidden` boolean, `updated_at` | ẩn danh sách việc cần làm, đồng bộ nhiều thiết bị |
| `shop_profiles` | `merchant_id` PK, `data` jsonb (mặc định `{}`), `updated_at` | thông tin giới thiệu cửa hàng (`intro`, `phone`, `hours`, `logoId`, `zaloOaId`); schema `ShopProfile` ở `@saas/schema`. Thêm trường thì không cần migration |

Cả hai: RLS `merchant_isolation`, quyền SELECT, INSERT, UPDATE.

## 10. Gói, hạn mức, tiện ích (015–018)

### `plans` — gói, bảng toàn cục
| Cột | Kiểu | Ghi chú |
|-----|------|---------|
| `key` | text | PK, `^[a-z][a-z0-9_-]{1,30}$` |
| `name` | text | |
| `limits` | jsonb | giới hạn theo khóa |

Gói có sẵn: `free` (Miễn phí) — `storage_bytes` 200 MB, `items.product` 500, `items.branch` 50, các loại nội dung khác 200. Quyền: chỉ SELECT.

### `entitlements` — quyền lợi cộng thêm
| Cột | Kiểu | Ghi chú |
|-----|------|---------|
| `id` | uuid | PK |
| `merchant_id` | uuid | FK CASCADE |
| `key` | text | cùng khóa với `plans.limits`, ví dụ `storage_bytes`, `items.branch` |
| `quota` | bigint | > 0, cộng vào giới hạn của gói |
| `expires_at` | timestamptz | NULL = không hết hạn |
| `source` | text | ví dụ `addon:storage-5gb`, `manual` |

**Hạn mức hiệu lực = giới hạn của gói + tổng `quota` còn hạn.** Mức đã dùng **không lưu bộ đếm**, tính thẳng từ bảng dữ liệu nên không lệch.
Quyền: `saas_app` **chỉ SELECT**. Chủ shop không tự cấp được; chỉ cấp qua `claim_addon()`.

### `addons` — danh mục tiện ích, bảng toàn cục
| Cột | Kiểu | Ghi chú |
|-----|------|---------|
| `key` | text | PK |
| `name` | text | |
| `entitlement_key`, `quota` | | quyền lợi được cấp |
| `months` | int | 1–60, mặc định 12 |
| `price_credit` | bigint | ≥ 0 |
| `sort_order`, `active` | | chỉ tiện ích `active` mới nhận được |

Tiện ích có sẵn: `storage-5gb`, `storage-30gb`, `storage-100gb`, `branch-1`, `branch-5`, `branch-20`. Giá xem BR-061.

### `plan_reminders` — hàng đợi thư nhắc gia hạn
| Cột | Ghi chú |
|-----|---------|
| `merchant_id`, `expires_at`, `kind` | PK. `kind`: `7d` \| `1d` \| `expired`. Khóa gồm `expires_at` nên gia hạn sang ngày mới thì có vòng nhắc mới |
| `created_at`, `attempts`, `next_attempt_at`, `processed_at`, `last_error` | như `alert_events` |

Thư gửi tới email các OWNER qua SMTP của nền tảng, không qua SMTP của shop. Quyền: SELECT; UPDATE chỉ 4 cột trạng thái gửi.

## 11. Ví Credit và hóa đơn (019, 021, 022)

**1 Credit = 1.000đ** (`credit_vnd()`, 021). Migration 019 ban đầu tính 1 Credit = 1đ; 021 đã đổi đơn vị và quy đổi lại sổ cũ.

### `wallets` — ví của shop (1-1)
| Cột | Kiểu | Ghi chú |
|-----|------|---------|
| `merchant_id` | uuid | PK, FK CASCADE |
| `topup_code` | text | `NAP` + 10 ký tự hex, unique, cố định theo shop: nội dung chuyển khoản để nạp |
| `balance` | bigint | ≥ 0, **bản tính sẵn**, luôn bằng `balance_after` của dòng sổ mới nhất |
| `updated_at` | timestamptz | |

### `credit_ledger` — sổ cái, chỉ ghi thêm
| Cột | Kiểu | Ghi chú |
|-----|------|---------|
| `id` | uuid | PK |
| `merchant_id` | uuid | FK `wallets` CASCADE |
| `delta` | bigint | ≠ 0; dương là nạp, âm là mua |
| `balance_after` | bigint | ≥ 0 |
| `kind` | text | `topup` \| `addon` \| `adjust` |
| `ref` | text | chống ghi trùng: `sepay:<tk>:<mã gd>`, `manual:<id gd>`, `addon:<key>:<id>`. Unique khi `kind = 'topup'` |
| `note` | text | 1–200 ký tự, hiển thị cho shop |
| `created_at` | timestamptz | `clock_timestamp()` |

Trigger `credit_ledger_no_update` chặn UPDATE và DELETE **kể cả với chủ bảng**. Chỉ xóa được khi ví đã bị xóa (xóa shop theo CASCADE).

### `platform_bank_transactions` — tiền vào tài khoản của nền tảng
| Cột | Kiểu | Ghi chú |
|-----|------|---------|
| `id` | uuid | PK |
| `provider_txn_id`, `account_number` | text | `UNIQUE (account_number, provider_txn_id)` |
| `amount` | bigint | > 0 |
| `content`, `reference_code` | text | |
| `transaction_at`, `received_at` | timestamptz | |
| `merchant_id` | uuid | shop đã khớp; NULL khi chưa khớp. FK `ON DELETE SET NULL` |
| `review` | text | `UNMATCHED` \| `AMBIGUOUS` \| `OTHER_ACCOUNT` \| `TOO_SMALL` (dưới 1.000đ) |
| `resolution` | text | `ASSIGNED` \| `REFUNDED` \| `IGNORED` (020) |
| `resolved_by`, `resolved_at`, `resolution_note` | | ghi cùng lúc với `resolution`; ghi chú 1–300 ký tự |

RLS: shop chỉ thấy giao dịch đã khớp với mình; quản trị nền tảng thấy hết (`platform_admin_read`).

### `billing_profiles` — thông tin xuất hóa đơn của shop (1-1)
| Cột | Kiểu | Ghi chú |
|-----|------|---------|
| `merchant_id` | uuid | PK, FK CASCADE |
| `buyer_type` | text | `company` \| `personal` |
| `tax_code` | text | 10 số, 10 số + `-` + 3 số, hoặc 12 số. Bắt buộc khi `company` |
| `legal_name` | text | 1–200 |
| `address` | text | 1–300 |
| `email` | text | 3–254 |

Quyền: SELECT, INSERT, UPDATE. Quản trị nền tảng đọc được.

### `invoices` — hóa đơn cho mỗi lần nạp
| Cột | Kiểu | Ghi chú |
|-----|------|---------|
| `id` | uuid | PK |
| `merchant_id` | uuid | FK CASCADE |
| `bank_tx_id` | uuid | unique, FK `platform_bank_transactions`: mỗi lần nạp một hóa đơn |
| `credits` | bigint | > 0 |
| `total_vnd`, `pretax_vnd`, `vat_vnd` | bigint | `pretax_vnd + vat_vnd = total_vnd` |
| `vat_rate` | numeric(4,2) | 0–<100, NULL = không tách VAT (biến `PLATFORM_VAT_RATE`) |
| `paid_at` | timestamptz | giờ ngân hàng |
| `status` | text | `PENDING` \| `ISSUED` |
| `buyer` | jsonb | chụp `billing_profiles` lúc xuất |
| `invoice_series`, `invoice_no`, `issued_on`, `issued_by`, `issued_at` | | có đủ khi và chỉ khi `ISSUED`. `UNIQUE (invoice_series, invoice_no)`; số 1–8 chữ số |

Quyền: `saas_app` chỉ SELECT. Ghi qua `wallet_credit_tx`, `platform_issue_invoice`, `platform_revise_invoice`.

### `invoice_revisions` — lịch sử thay thế, điều chỉnh hóa đơn (022)
| Cột | Ghi chú |
|-----|---------|
| `id`, `invoice_id` (FK CASCADE) | |
| `action` | `REPLACED` (thay thế, chụp lại người mua mới) \| `CORRECTED` (điều chỉnh, giữ người mua) |
| `old_series`, `old_no`, `old_issued_on`, `old_buyer` | số cũ trước khi đổi |
| `reason` | 1–300 ký tự |
| `created_by`, `created_at` | |

Trigger chặn UPDATE và DELETE như `credit_ledger`. RLS `via_invoice`: đọc được khi đọc được hóa đơn gốc.

## 12. Quản trị nền tảng (019, 020, 022)

| Bảng | Ghi chú |
|------|---------|
| `platform_admins` | `user_id` PK. **Chỉ cấp bằng quyền DB** (`pnpm --filter api platform-admin`); ứng dụng chỉ SELECT |
| `platform_secrets` | `name` PK, `value_hash`. Băm khóa webhook SePay của nền tảng, đồng bộ từ biến môi trường lúc migrate. RLS bật, không policy, không GRANT: `saas_app` không đọc được |
| `platform_reminders` | `kind` PK (`invoices_pending`), `last_sent_at`, `last_error`. Khóa chống gửi trùng thư nhắc hóa đơn quá hạn |

## 13. Hàm SECURITY DEFINER

Các hàm chạy bằng quyền chủ bảng, `SET search_path = public, pg_temp`, `REVOKE ALL FROM PUBLIC`, chỉ GRANT cho `saas_app`. Đây là **đường duy nhất** để làm các việc mà `saas_app` không có quyền ghi trực tiếp.

| Hàm | Ai gọi | Làm gì | Lỗi |
|-----|--------|--------|-----|
| `current_merchant_id()`, `current_user_id()` | mọi policy | đọc `app.merchant_id`, `app.user_id` | |
| `is_platform_admin()` | policy, hàm quản trị | người dùng hiện tại có trong `platform_admins` | |
| `pending_alert_merchants(at, n)` | tác vụ nền thư | mã shop có thư đến hạn | |
| `enqueue_plan_reminders(at)` | tác vụ nền | xếp thư nhắc 7d / 1d / expired cho shop `active` có gói hết hạn trong 7 ngày tới hoặc 3 ngày qua | |
| `pending_plan_reminder_merchants(at, n)` | tác vụ nền | mã shop có thư nhắc gói chờ gửi | |
| `claim_addon(key, now)` | `POST /v1/addons/:key/claim` | trừ Credit, cấp `entitlements` có hạn `months` tháng, cho shop trong phiên | `P0002` → `ADDON_NOT_FOUND`; `CR001` → `INSUFFICIENT_CREDIT` |
| `wallet_open()` | ví | tạo ví và mã nạp nếu chưa có | |
| `wallet_post(...)` | **nội bộ**, không GRANT | khóa ví `FOR UPDATE`, ghi sổ, đổi số dư | `CR001` không đủ Credit |
| `wallet_credit_tx(tx, shop, vat, ref, note)` | **nội bộ**, không GRANT | quy đổi `amount / 1000` ra Credit (phần lẻ không quy đổi, ghi vào note), ghi sổ, tạo hóa đơn `PENDING` | `CR004` → `AMOUNT_TOO_SMALL` |
| `wallet_topup(key, ..., codes, vat)` | webhook SePay nền tảng | tự kiểm khóa webhook với `platform_secrets`, ghi giao dịch một lần, khớp mã nạp, cộng Credit. Trả `credited` \| `duplicate` \| `ignored` \| mã `review` | `28000` khóa sai |
| `platform_assign_topup(tx, code, note, vat)` | quản trị | gán giao dịch chưa khớp cho ví có mã nạp `code` | `42501`, `P0002`, `CR002` → `ALREADY_HANDLED`, `CR003` → `WALLET_NOT_FOUND` |
| `platform_close_topup(tx, REFUNDED\|IGNORED, note)` | quản trị | đóng giao dịch, không cộng cho ai | như trên |
| `platform_issue_invoice(id, series, no, on)` | quản trị | `PENDING` → `ISSUED`, chụp `billing_profiles` vào `buyer` | `CR002` → `ALREADY_ISSUED`; trùng số → `INVOICE_NO_TAKEN` |
| `platform_revise_invoice(id, action, series, no, on, reason)` | quản trị | ghi `invoice_revisions` rồi đổi số hóa đơn | `CR005` → `NOT_ISSUED`; `CR006` số không đổi, `CR007` ngày thay thế trước ngày gốc → `400 INVALID_INPUT` |
| `claim_invoice_reminder(...)`, `release_invoice_reminder(...)` | tác vụ nền | giành lượt gửi thư nhắc hóa đơn quá hạn cho quản trị; gửi lỗi thì nhả lượt để thử lại | |

Các hàm quản trị tự kiểm `is_platform_admin()` trong DB. Việc **nhập lại mật khẩu** (BR-066) kiểm ở API trước khi gọi hàm.

## 14. Bảng tóm tắt RLS và quyền `saas_app`

| Bảng | RLS | `saas_app` được |
|------|-----|-----------------|
| `merchants` | isolation + member_read + admin_read | SELECT; INSERT `(id, name)`; UPDATE `(name)` |
| `apps` | isolation + member_read | SELECT, INSERT, UPDATE, DELETE |
| `app_drafts` | isolation | SELECT, INSERT, UPDATE, DELETE |
| `app_releases` | isolation | SELECT, INSERT |
| `users`, `auth_sessions`, `account_tokens` | không | SELECT, INSERT, UPDATE |
| `merchant_members` | read / write riêng | SELECT, INSERT, UPDATE, DELETE |
| `media` | isolation | SELECT, INSERT, DELETE |
| `content_items` | isolation | SELECT, INSERT, UPDATE, DELETE |
| `orders` | isolation | SELECT, INSERT; UPDATE `(status, updated_at, paid_amount, paid_at)` |
| `order_items` | isolation | SELECT, INSERT |
| `payment_accounts` | isolation | SELECT, INSERT, UPDATE |
| `bank_transactions` | isolation | SELECT, INSERT; UPDATE `(order_id, review)` |
| `alert_settings` | isolation | SELECT, INSERT, UPDATE |
| `alert_events` | isolation | SELECT, INSERT; UPDATE 4 cột gửi |
| `booking_settings`, `booking_staff` | isolation | SELECT, INSERT, UPDATE |
| `bookings` | isolation | SELECT, INSERT; UPDATE 7 cột (mục 8) |
| `setup_preferences`, `shop_profiles` | isolation | SELECT, INSERT, UPDATE |
| `plans`, `addons`, `platform_admins` | không | SELECT |
| `entitlements` | isolation | SELECT |
| `plan_reminders` | isolation | SELECT; UPDATE 4 cột gửi |
| `wallets` | isolation (chỉ USING) + admin_read | SELECT |
| `credit_ledger` | isolation (chỉ USING) | SELECT |
| `platform_bank_transactions` | isolation + admin_read | SELECT |
| `billing_profiles` | isolation + admin_read | SELECT, INSERT, UPDATE |
| `invoices` | isolation + admin_read | SELECT |
| `invoice_revisions` | via_invoice | SELECT |
| `platform_secrets` | bật, không policy | không có quyền |
| `platform_reminders` | bật, không policy | không có quyền (chỉ qua hàm) |

## 15. Thêm bảng hoặc cột mới

Xong khi:
- [ ] Migration mới `0NN_<tên>.sql` (số tiếp theo, hiện là **025**), không sửa migration đã chạy.
- [ ] Bảng của shop có `merchant_id NOT NULL`, `ENABLE ROW LEVEL SECURITY`, policy `merchant_isolation` có cả `USING` và `WITH CHECK`.
- [ ] Tham chiếu bảng khác của shop bằng FK kép `(x_id, merchant_id)`.
- [ ] GRANT cho `saas_app` đúng mức cần: ưu tiên `UPDATE (cột ...)`, không cấp DELETE nếu nghiệp vụ không xóa.
- [ ] Tiền là `bigint`; chuỗi có `CHECK` độ dài; trạng thái có `CHECK (... IN (...))`.
- [ ] Ghi hộ nhiều shop hoặc ghi vào bảng mà `saas_app` không có quyền: viết hàm SECURITY DEFINER, `SET search_path`, `REVOKE ALL FROM PUBLIC`.
- [ ] Test integration chéo tenant: shop A không đọc, không sửa được dòng của shop B (`../.kiro/test_rules.md`).
- [ ] Cập nhật file này (bảng, mục 13 nếu có hàm, mục 14) và dòng "Sinh từ migration ... ngày ..." ở đầu.
