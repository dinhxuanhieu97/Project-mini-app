# 02 — Thuật ngữ và luật nghiệp vụ (Business Rules)

> **Đọc file này khi:** viết hoặc sửa logic về tài khoản, quyền, giao diện, nội dung, đơn hàng, thanh toán, đặt lịch, thông báo, gói, Credit; hoặc khi viết test cho các logic đó.
> **Nguồn sự thật cho:** thuật ngữ hệ thống và mọi luật `BR-xxx`. Đây là căn cứ để viết test và mã.
> **Không chứa:** cột và kiểu dữ liệu (→ [03-data-model.md](03-data-model.md)), route và payload (→ [05-api.md](05-api.md)), màn hình (→ [06-ui-web.md](06-ui-web.md), [ui-mobile.md](ui-mobile.md)).

Các con số trong file này đối chiếu với mã ngày 08/12/2026: `saas-shared/schema/src/*`, `saas-api/src/**/*.service.ts`, `saas-api/src/app.module.ts`, `common/rate-limits.ts` và các migration.
- Mỗi luật có một mã `BR-xxx`. Không xóa mã, không dùng lại số.
- Luật bị bỏ thì ghi "Bỏ — <lý do>, <ngày>".
- Mã `Sxx` trong ngoặc là phát hiện đã ghi ở `../task.md`. Bằng chứng nằm ở mục cùng mã trong `../decision.md`.

---

# Phần 1 — Thuật ngữ

| Thuật ngữ | Khóa trong mã / DB | Định nghĩa | Luật |
|---|---|---|---|
| **Nền tảng** | — | Hệ thống SaaS này: API, Portal, Mini App chung. Là bên đứng tên Mini App với Zalo (ADR-001). | — |
| **Shop / cửa hàng** | `merchants` | Một doanh nghiệp dùng nền tảng (tenant). Mọi dữ liệu nghiệp vụ gắn `merchant_id`. | BR-050 |
| **Tài khoản** | `users` | Người đăng nhập Portal bằng email và mật khẩu. Một tài khoản có thể thuộc nhiều shop. | BR-002, BR-008 |
| **Thành viên** | `merchant_members` | Quan hệ tài khoản ↔ shop, kèm vai trò `OWNER`, `ADMIN` hoặc `STAFF`. | BR-001, BR-072 |
| **Lời mời** | `merchant_invites` | Lời mời vào shop gửi qua email, hạn 7 ngày. | BR-071 |
| **2FA** | `users.totp_*`, `recovery_codes` | Xác thực hai lớp bằng ứng dụng xác thực; tùy chọn, mỗi người tự bật hoặc tắt. | BR-070 |
| **Nhật ký bảo mật** | `security_events` | Sổ chỉ thêm dòng ghi các thao tác về thành viên và 2FA. | BR-072 |
| **Quản trị nền tảng** | `platform_admins` | Tài khoản của bên vận hành nền tảng: duyệt tiền nạp, xuất hóa đơn. Không phải vai trò trong shop. | BR-066 |
| **Khách** | — | Người dùng cuối của shop, mở Mini App trong Zalo. Hiện chưa có tài khoản khách; khách được nhận diện bằng SĐT trên đơn hoặc lịch. | BR-010, T4 |
| **App** | `apps` | Một kênh của shop. Hiện mỗi shop có một app `kind = 'miniapp'`; `website` để dành. | BR-030 |
| **App Config** | `app_drafts.config` | JSON mô tả giao diện: theme, điều hướng, trang, khối. Kiểm bằng Zod `AppConfig`. | BR-035 |
| **Bản nháp** | `app_drafts` | App Config đang sửa, có `revision` để chống hai người ghi đè nhau. Khách không thấy. | BR-030 |
| **Bản phát hành** | `app_releases` | Bản chụp bất biến của bản nháp tại lúc **Xuất bản**, đánh số `version` 1, 2, 3… | BR-030, BR-037 |
| **Phiên bản runtime** | `runtime_version`, `RUNTIME_VERSION` | Phiên bản Mini App đang chạy trên Zalo. Quyết định tập khối được phép dùng. | BR-037 |
| **Khối** | `blocks[].type` | Một thành phần giao diện trên trang: Đầu trang, Banner, Thao tác nhanh… Có 11 loại. | BR-035 |
| **Trang hệ thống** | `SYSTEM_PAGES` | 10 trang cố định của Mini App; chỉ Trang chủ được ghép khối tự do. | BR-035 |
| **Nội dung** | `content_items` | Dữ liệu CMS gồm 7 loại: `banner`, `service`, `promotion`, `post`, `category`, `product`, `branch`. Khách thấy ngay khi lưu. | BR-030 |
| **Biến thể** | `data.variants[]` | Lựa chọn của sản phẩm (cỡ, màu…), mỗi biến thể có giá riêng. | BR-031 |
| **Ảnh** | `media` | File ảnh shop tải lên, tính vào dung lượng của shop. | BR-033 |
| **Thông tin cửa hàng** | `shop_profiles` | Logo, giới thiệu, hotline, giờ mở cửa. Một logo duy nhất cho cả shop. | BR-034 |
| **Đơn hàng** | `orders`, `order_items` | Đơn khách đặt trong Mini App. Mã đọc được dạng `DH-7K3D2Q`. | BR-010, BR-011 |
| **`clientRef`** | `client_ref` | UUID do thiết bị khách tạo cho mỗi lần đặt đơn hoặc lịch, dùng để chống tạo trùng và để xem lại. | BR-010, BR-021 |
| **Thanh toán** | `payment_method` | `cod` (trả khi nhận) hoặc `bank` (chuyển khoản). | BR-012 |
| **Tài khoản nhận tiền** | `payment_accounts` | Tài khoản ngân hàng của shop, nhận tiền chuyển khoản qua SePay. | BR-005, BR-013 |
| **Giao dịch ngân hàng** | `bank_transactions` | Tiền vào tài khoản của shop, do webhook SePay báo. Giao dịch nào không khớp được với đơn thì ghi lý do vào `review`. | BR-013 |
| **Lịch hẹn** | `bookings` | Lịch khách đặt (`source = 'online'`) hoặc shop tự thêm (`'shop'`). Mã dạng `LH-…`. | BR-020 → BR-027 |
| **Cài đặt đặt lịch** | `booking_settings`, `booking_staff` | Ngày và giờ mở cửa, bước giờ, nhân viên, số khách cùng lúc. | BR-020 |
| **Thông báo email** | `alert_settings`, `alert_events` | Thư báo đơn mới, đơn đã thanh toán, lịch mới, nhắc lịch. Gửi cho **shop**, không gửi cho khách. | BR-016 |
| **Gói** | `plans`, `merchants.plan_key` | Bộ giới hạn mặc định. Hiện chỉ có gói `free`. | BR-060 |
| **Quyền lợi cấp thêm** | `entitlements` | Hạn mức cộng thêm vào gói, có thể có hạn dùng. Nguồn: tiện ích hoặc cấp tay. | BR-060, BR-061 |
| **Tiện ích** | `addons` | Hàng bán bằng Credit: thêm dung lượng, thêm chi nhánh, hiệu lực 12 tháng. | BR-061 |
| **Hạn dùng gói** | `merchants.plan_expires_at` | `NULL` = không hết hạn. Hết hạn thì shop bị khóa mềm. | BR-062 |
| **Credit** | `wallets`, `credit_ledger` | Đơn vị trả tiền trong nền tảng, 1 Credit = 1.000đ. Số dư lưu trên ví; mọi biến động ghi vào sổ cái chỉ thêm dòng. | BR-063 |
| **Mã nạp** | `wallets.topup_code` | Mã cố định của mỗi ví, dạng `NAP` + 10 ký tự hex. Ghi trong nội dung chuyển khoản khi nạp Credit. | BR-063 |
| **Hóa đơn Credit** | `invoices`, `invoice_revisions` | Hóa đơn VAT cho mỗi lần nạp. Do quản trị nền tảng xuất tay. | BR-064 |
| **Kho mẫu** | `TEMPLATES` (`saas-api/src/templates/catalog.ts`) | 4 mẫu shop dựng sẵn: spa, thời trang, F&B, siêu thị mini. | BR-040 |
| **Các bước bắt đầu** | `setup_preferences`, `SetupStatus` | Khung hướng dẫn trên Tổng quan: thêm nội dung, bật đặt lịch, xuất bản, tài khoản nhận tiền, email. | BR-041 |
| **Mã xem thử** | `preview` (query) | Mã ký có hạn 30 phút, cho phép mở bản nháp trên điện thoại. | BR-036 |
| **Khóa mềm** | `@BuilderWrite()`, `402 PLAN_EXPIRED` | Gói hết hạn: chặn mọi thao tác sửa giao diện và nội dung; app khách và xử lý đơn vẫn chạy. | BR-062 |

---

# Phần 2 — Luật nghiệp vụ

## 1. Nền tảng chung

### BR-050 — Cô lập dữ liệu giữa các shop
- Không đọc hay ghi được dữ liệu của shop này từ shop khác, kể cả khi mã ứng dụng có lỗi.
- Bảng nào chứa dữ liệu của shop thì có `merchant_id` và policy `merchant_isolation`. Policy so `merchant_id` với `current_merchant_id()`, hàm này đọc `app.merchant_id` của transaction. Thiếu biến này thì không thấy dòng nào (mặc định đóng).
- Ứng dụng kết nối bằng role `saas_app` (NOSUPERUSER, NOBYPASSRLS). API dừng khởi động nếu role DB là superuser hoặc có BYPASSRLS.
- Bảng con tham chiếu bảng cha bằng **khóa ngoại kép** `(id, merchant_id)`. Ví dụ: một dòng `order_items` không thể trỏ sang đơn của shop khác.
- Mọi thay đổi chạm tới dữ liệu phải có **test chéo tenant**: tạo dữ liệu ở shop A, gọi từ shop B thì phải nhận 404 hoặc thấy danh sách rỗng (`../.kiro/test_rules.md`).

### BR-051 — Tiền là số nguyên VND
- Mọi số tiền (giá, tổng đơn, số đã trả, tiền giao dịch) là số nguyên đồng: `bigint` trong DB, `z.number().int()` trong schema. Không có phần lẻ.
- Giá một mục: `0` đến `1.000.000.000`đ.
- Credit cũng là số nguyên (BR-063).

### BR-052 — Ngày giờ theo Việt Nam
- Thời điểm lưu dạng `timestamptz` (UTC).
- Mọi phép tính theo ngày lịch dùng múi giờ `Asia/Ho_Chi_Minh`: ngày mở cửa, giờ trống, ngày trên hóa đơn, nhắc hết hạn.
- Ngày gửi qua API theo dạng `YYYY-MM-DD`, giờ theo dạng `HH:mm`.

### BR-053 — Khóa chính và mã đọc được
- Khóa chính là UUIDv7, do ứng dụng sinh (`uuid` v7), cột không có giá trị mặc định.
- Ngoại lệ: các bảng tiền của nền tảng (`credit_ledger`, `platform_bank_transactions`, `invoices`, `invoice_revisions`, `account_tokens`) để DB tự sinh bằng `gen_random_uuid()`, vì dòng được tạo bên trong hàm SQL.
- Mã cho người đọc gồm tiền tố, gạch nối và 6 ký tự lấy từ bảng `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` (bỏ 0, 1, I, O để khỏi đọc nhầm).
  - Đơn: `DH-7K3D2Q`. Lịch: `LH-…`.
  - Mã là duy nhất trong một shop.

### BR-054 — Giới hạn tần suất theo IP
Số mặc định nằm ở `DEFAULT_RATE_LIMITS` và `app.module.ts`, đổi được bằng biến môi trường. Bộ đếm nằm trong RAM của tiến trình, nên chạy nhiều bản API thì phải chuyển sang Redis trước (S24, S86).

| Hành động | Giới hạn | Khi vượt |
|---|---|---|
| Mọi `/v1/public/*` trừ webhook | 1.200 lần/phút/IP (nâng từ 600 ở S88 vì nhiều khách 4G dùng chung IP CGNAT) | `429 TOO_MANY_REQUESTS` + `Retry-After` |
| Đăng nhập | 30 lần/15 phút/IP; 5 lần sai/15 phút cho mỗi cặp IP + email | `429` |
| Đăng ký | 5 tài khoản/giờ/IP | `429` |
| Thư tài khoản (quên mật khẩu, gửi lại xác minh) | 10/giờ/IP và 3/giờ/email | `429` |
| Dùng mã (đặt lại, xác minh) | 30 lần/giờ/IP | `429` |
| Đặt đơn | 100 lần/10 phút/IP; 5 đơn/giờ/SĐT | `429 TOO_MANY_ORDERS` |
| Đặt lịch | 60 lần/10 phút/IP; tối đa 3 lịch sắp tới cho mỗi SĐT | `429 TOO_MANY_BOOKINGS` |

- IP của khách lấy từ `X-Forwarded-For`, chỉ khi request đi qua proxy được tin (`TRUST_PROXY`, mặc định `loopback, uniquelocal`). Khách tự khai header này thì không lách được.

## 2. Tài khoản và vai trò

### BR-001 — Vai trò trong shop

| Việc | OWNER | ADMIN | STAFF |
|---|:-:|:-:|:-:|
| Xem giao diện, nội dung, ảnh, Tài nguyên, Kho tiện ích | ✓ | ✓ | ✓ |
| Xem và đổi trạng thái đơn hàng, lịch hẹn; thêm lịch, đổi giờ | ✓ | ✓ | ✓ |
| Xem giao dịch chuyển khoản | ✓ | ✓ | ✓ |
| Sửa nháp, xuất bản, rollback, tạo mã xem thử | ✓ | ✓ | — |
| Thêm, sửa, xóa nội dung và ảnh; nhập CSV; sửa Thông tin cửa hàng | ✓ | ✓ | — |
| Cài đặt đặt lịch; Các bước bắt đầu; nhận tiện ích; Ví Credit; thông tin xuất hóa đơn | ✓ | ✓ | — |
| Xem cài đặt email và tài khoản nhận tiền | ✓ | ✓ | — |
| Xem thành viên, lời mời, nhật ký bảo mật; mời và gỡ **STAFF** | ✓ | ✓ | — |
| Mời và gỡ **ADMIN** hay **OWNER**; đổi vai trò | ✓ | — | — |
| **Sửa** cài đặt email, gửi thư thử; **sửa** tài khoản nhận tiền, tạo khóa webhook | ✓ | — | — |

- Vai trò kiểm ở API bằng `@MerchantRoles(...)`. Portal ẩn nút theo vai trò, nhưng đó chỉ là để tiện dùng; chặn thật nằm ở API.
- Người không phải thành viên của shop gọi API → `403 NOT_A_MEMBER`.
- Thành viên vào shop qua lời mời (BR-071). Ai cũng tự rời shop được, trừ chủ cuối cùng (BR-072).

### BR-002 — Phiên đăng nhập
- Access token: JWT HS256, sống **15 phút**, ký bằng `JWT_SECRET` (≥ 32 ký tự).
- Refresh token: sống **30 ngày**, chỉ lưu dạng băm (`auth_sessions.refresh_hash`), **xoay vòng** mỗi lần dùng.
- Dùng lại một refresh token đã xoay thì **thu hồi cả nhóm phiên** (`family_id`) và trả `401 REFRESH_REUSED`.
- Mật khẩu dài 10–128 ký tự (`PASSWORD_RULE`), băm bằng scrypt.

### BR-003 — Khóa khi nhập sai
- Mọi lỗi đăng nhập trả **cùng một thông báo** (`401 INVALID_CREDENTIALS`), để không lộ email nào có tài khoản.
- Theo IP và email: 5 lần sai trong 15 phút thì chặn (BR-054).
- Theo tài khoản: 20 lần sai liên tiếp trên mọi IP thì khóa cả tài khoản 15 phút. Đặt lại mật khẩu thì mở khóa.

### BR-004 — Token không ra trình duyệt
- Portal (Next.js) giữ access token và refresh token trong cookie HttpOnly.
- Trình duyệt chỉ gọi `/api/proxy/*` của Portal. Proxy gắn token, tự làm mới khi gặp 401, và chỉ một tiến trình Portal được làm mới tại một thời điểm (S24).
- Mini App không có token. Mini App chỉ gọi `/v1/public/*`.

### BR-005 — Tài khoản nhận tiền chỉ chủ shop cài
- Chỉ **OWNER** sửa được tài khoản nhận tiền và tạo khóa webhook. Thao tác này phải **nhập lại mật khẩu**; sai thì trả `400 WRONG_PASSWORD`.
- Khóa webhook chỉ hiện **một lần** khi tạo. DB chỉ giữ dạng băm.

### BR-006 — Xác minh email
- Đăng ký xong thì hệ thống gửi thư xác minh. Liên kết có hạn **3 ngày**, chỉ dùng một lần. Thư gửi lỗi không làm hỏng việc đăng ký.
- Chưa xác minh email thì **không Xuất bản và không rollback được** (`403 EMAIL_NOT_VERIFIED`). Mọi việc khác vẫn làm được. Portal hiện dải nhắc có nút gửi lại thư.
- Đổi email thì mã cũ hết hiệu lực, vì mã gắn với email tại lúc gửi.

### BR-007 — Quên và đặt lại mật khẩu
- `password/forgot` **luôn trả 202**, dù email có tài khoản hay không. Liên kết có hạn **30 phút**, dùng một lần. Tạo mã mới thì mã cũ cùng loại bị hủy.
- Đặt lại thành công thì:
  - mở khóa tài khoản;
  - coi email là đã xác minh;
  - **thu hồi mọi phiên** đang có;
  - gửi thư báo mật khẩu đã đổi.
- Chưa cấu hình SMTP nền tảng thì trả `503 MAIL_UNAVAILABLE`. SMTP lỗi khi gửi thì trả `502 MAIL_FAILED`.
- Mã trong thư chỉ lưu dạng băm SHA-256 (`account_tokens`).

### BR-008 — Đăng ký và nhiều shop
- Đăng ký tạo cùng lúc tài khoản, shop (người đăng ký là **OWNER**), một app Mini App và bản nháp mặc định. Có `templateSlug` thì shop được tạo từ mẫu (BR-040).
- Người đã đăng nhập tạo thêm shop qua `POST /v1/manage/shops`. Mỗi tài khoản là OWNER của **tối đa 10 shop** (`MAX_OWNED_SHOPS`); vượt thì trả `422 SHOP_LIMIT`.
- Portal chọn shop đang thao tác và gửi kèm header `x-merchant-id`. Thiếu header ở route cần shop thì trả `400 MERCHANT_REQUIRED`.

### BR-009 — Shop tạm ngưng
- `merchants.status = 'suspended'`: mọi route quản lý trả `403 MERCHANT_SUSPENDED`; các route công khai coi shop như không tồn tại (BR-032).
- Chưa có màn tạm ngưng: hiện chỉ đặt được bằng SQL quản trị.

### BR-070 — Xác thực hai lớp (TOTP)
- 2FA là **tùy chọn** cho mọi vai trò (chủ dự án quyết 08/12, thay luật bắt buộc với OWNER của T5). Mỗi tài khoản tự bật hoặc tắt bằng công tắc ở trang **Cài đặt** (`/account`), sau khi đăng nhập. Ai không muốn nhập mã mỗi lần đăng nhập thì tắt.
- Mã lấy từ ứng dụng xác thực: 6 số, 30 giây một lần (RFC 6238). Mã lệch ±1 bước vẫn được chấp nhận; một mã đã dùng thì không dùng lại được (`users.totp_last_step`).
- Bật 2FA:
  - `2fa/setup` sinh khóa bí mật mới, lưu tạm (`totp_pending_enc`). Gọi lại thì khóa tạm cũ bị thay.
  - `2fa/enable` cần mật khẩu và mã đúng. Bật xong thì trả **8 mã khôi phục** dạng `xxxx-xxxx`. Mã khôi phục chỉ hiện một lần, DB chỉ giữ dạng băm SHA-256, mỗi mã dùng một lần.
  - Bật 2FA thì **thu hồi mọi phiên khác** của tài khoản và gửi thư báo.
- Khóa bí mật mã hóa bằng `SecretBox` (khóa con HKDF `totp-secret-v1`), không bao giờ trả lại sau khi bật.
- Tắt 2FA hay tạo lại mã khôi phục cần mật khẩu **và** mã (TOTP hoặc mã khôi phục). Tắt 2FA thì gửi thư báo. Tạo lại thì mọi mã khôi phục cũ hết hiệu lực.
- Đăng nhập khi đã bật 2FA:
  - Mật khẩu đúng mà thiếu mã → `401 OTP_REQUIRED`. Lượt này không tính là sai.
  - Mã sai → `401 INVALID_OTP`, tính như nhập sai mật khẩu (BR-003).
- Chưa bật hay đã tắt 2FA thì vẫn dùng đủ quyền của vai trò; API không chặn thao tác nào vì thiếu 2FA. (Trước 08/12: OWNER chưa bật bị `403 TWO_FACTOR_SETUP_REQUIRED`, đã bỏ.)
- Bật, tắt 2FA và tạo lại mã khôi phục được ghi vào nhật ký bảo mật (BR-072).

### BR-071 — Mời thành viên
- OWNER mời được mọi vai trò. ADMIN chỉ mời được **STAFF**. Thư mời gửi về email người được mời, liên kết có hạn **7 ngày**, chỉ dùng một lần; DB chỉ giữ mã băm.
- Mỗi shop có tối đa **20 lời mời đang chờ**; vượt thì `422 INVITE_LIMIT`. Email đã là thành viên thì `409 ALREADY_MEMBER`. Mời lại cùng email thì lời mời cũ bị hủy.
- Gửi thư lỗi thì lời mời bị hủy và API trả `502 MAIL_FAILED`, để không còn lời mời mà người nhận không biết. Chưa cấu hình SMTP nền tảng thì `503 MAIL_UNAVAILABLE`.
- Thu hồi lời mời: OWNER thu hồi được mọi lời mời; ADMIN chỉ thu hồi lời mời STAFF.
- Nhận lời mời ở trang `/invite`:
  - Đã đăng nhập: email tài khoản phải **trùng** email được mời, nếu không thì `403 INVITE_EMAIL_MISMATCH`.
  - Chưa có tài khoản: đăng ký kèm `inviteToken`. Lúc đó **không tạo shop mới**, người đăng ký vào thẳng shop mời.
  - Nhận lời mời thì email được coi là đã xác minh, vì người nhận đã mở thư.
- Lời mời sai mã, hết hạn, đã dùng hay đã thu hồi đều trả `400 INVALID_TOKEN`, không nói rõ lý do.

### BR-072 — Đổi vai trò, gỡ thành viên, nhật ký bảo mật
- Chỉ OWNER đổi vai trò. OWNER gỡ được mọi thành viên; ADMIN chỉ gỡ được STAFF. Ai cũng tự rời shop được.
- Shop luôn còn ít nhất **một OWNER**: hạ vai trò hay gỡ chủ cuối cùng thì `409 LAST_OWNER`. Hai thao tác cùng lúc cũng không làm shop mất chủ, vì các dòng thành viên được khóa trước khi kiểm.
- Thành viên bị gỡ thì mất quyền vào shop ngay ở lần gọi API kế tiếp.
- **Nhật ký bảo mật** (`security_events`) chỉ thêm dòng, không sửa không xóa. Ghi: mời, thu hồi lời mời, nhận lời mời, đổi vai trò, gỡ thành viên, bật và tắt 2FA, tạo lại và dùng mã khôi phục. OWNER và ADMIN xem 50 dòng mới nhất của shop ở trang **Thành viên**.

## 3. Giao diện và xuất bản

### BR-030 — Nội dung hiện ngay, giao diện phải xuất bản
- **Nội dung** (sản phẩm, danh mục, banner, dịch vụ, ưu đãi, tin tức, chi nhánh) và **Thông tin cửa hàng** đổi là khách thấy ngay.
- **Giao diện** (màu, tên app, khẩu hiệu, điều hướng, khối) đi theo trình tự sau:
  1. **Lưu nháp**: ghi đè bản nháp, kèm `revision` đã đọc. `revision` lệch thì trả `409 REVISION_CONFLICT`, người dùng tải lại rồi sửa tiếp.
  2. **Xuất bản**: kiểm bản nháp, chụp thành `app_releases` với `version` mới, rồi trỏ `apps.published_release_id` vào bản đó.
- Bản phát hành **bất biến**: role ứng dụng không sửa được App Config đã phát hành.

### BR-035 — Giới hạn của App Config
- **Theme:** màu chủ đạo dạng hex, bo góc 0–24 (mặc định 12).
- **Điều hướng:** 2–5 tab; mỗi tab là một trang hệ thống, nhãn 1–20 ký tự.
- **Trang hệ thống** (10): `home`, `products`, `services`, `news`, `cart`, `account`, `promotions`, `branches`, `orders`, `about`.
- **Khối** (11 loại, mỗi trang tối đa 50 khối):

  | Loại | Kiểu hiển thị |
  |---|---|
  | `header` | 5 kiểu `h1`–`h5` |
  | `banner` | 5 tỉ lệ: `16:9`, `2:3`, `1:1`, `3:1`, `16:9-peek` |
  | `quick_actions` | 5 kiểu; 1–16 nút |
  | `category_grid` | `grid`, `scroll`, `chips` |
  | `product_grid` | `grid-2`, `scroll`, `list`; 1–20 mục |
  | `service_grid` | lưới dịch vụ, 1–20 mục |
  | `promotion` | lưới ưu đãi, 1–10 mục |
  | `cta_oa` | nút quan tâm hoặc chat với Zalo OA |
  | `news` | tin tức, 1–10 mục |
  | `benefits` | lợi ích, 1–6 mục |
  | `membership` | thẻ thành viên |

- Khối **không chứa dữ liệu nhập cứng** như sản phẩm hay dịch vụ. Khối chỉ chọn nguồn dữ liệu (`latest`, `featured`, `category`), còn dữ liệu lấy từ CMS.
- Màu riêng của từng khối (`style`) chỉ đổi kiểu dáng, không đổi tính năng (ADR-001 D2).
- **Không có liên kết ra website ngoài.** Kiểu `Link` chỉ trỏ tới trang trong app (Zalo cấm điều hướng ra ngoài, ADR-001).

### BR-036 — Xem thử bản nháp
- OWNER hoặc ADMIN tạo **mã xem thử** có hạn **30 phút**. Mã được ký, gắn với app.
- `miniapp-launch?merchantId=…&preview=<mã>` trả **bản nháp** thay cho bản đã xuất bản. Mã sai hoặc hết hạn thì trả `401 PREVIEW_EXPIRED`.
- Portal hiện QR chứa đường dẫn này để mở trên điện thoại.

### BR-037 — Phiên bản runtime và rollback
- Khi xuất bản, API kiểm App Config với **phiên bản runtime đang chạy** (`RUNTIME_VERSION`). Config có khối mà runtime không hỗ trợ thì trả `422 NOT_PUBLISHABLE`, kèm `issues` chỉ ra từng chỗ sai.
- **Rollback** về một `version` cũ chỉ **trỏ `apps.published_release_id` sang bản đó**. Rollback không tạo bản mới và không xóa lịch sử, nên vẫn rollback ngược lại được. Bản nháp giữ nguyên. Bản cũ không còn tương thích runtime thì trả `422 NOT_PUBLISHABLE`.
- Xuất bản và rollback đòi email đã xác minh (BR-006) và gói còn hạn (BR-062).

## 4. Nội dung và ảnh

### BR-031 — Danh mục và sản phẩm
- Danh mục tối đa **2 cấp**: danh mục con có `parent_id`; không được làm cha của chính nó.
- Sản phẩm có:
  - ảnh chính (`imageId`) và tối đa **5 ảnh thêm** (`gallery`);
  - tối đa **20 biến thể**, tên không trùng nhau.
- Sản phẩm không có biến thể phải có giá bán. Giá gốc, nếu có, phải ≥ giá bán.
- Sản phẩm có biến thể thì giá hiển thị là **giá thấp nhất** của các biến thể, và không dùng `unit` hay giá gốc.
- Dịch vụ có giá, giá gốc (≥ giá bán), số buổi 1–100, thời lượng 5–1.440 phút.
- Không có trường điểm đánh giá, lượt bán hay lượt dùng. Các số này phải đến từ dữ liệu khách thật, không cho shop tự nhập.

### BR-032 — Điều kiện để khách thấy
- Route công khai chỉ trả dữ liệu khi shop đang `active` và **đã xuất bản** ít nhất một lần; mục phải đang `visible`.
- Sản phẩm, hoặc danh mục chứa nó, đang ẩn thì trang chi tiết trả 404.

### BR-033 — Ảnh
- Ảnh nhận dạng JPEG, PNG, WebP; kiểm bằng magic bytes, không tin `Content-Type`. Mỗi ảnh ≤ **3 MB** (`413 FILE_TOO_LARGE`).
- Tổng dung lượng theo hạn mức `storage_bytes`: gói Miễn phí có **200 MB**, cộng thêm phần mua bằng tiện ích (`413 QUOTA_EXCEEDED`).
- **Ảnh đang dùng không xóa được** (`409 MEDIA_IN_USE`). Ảnh tính là đang dùng khi nó là ảnh chính hoặc ảnh thêm của nội dung, logo, hoặc nằm trong bản nháp hay bất kỳ bản phát hành nào.
- **Dọn ảnh** mặc định chỉ liệt kê. Chỉ khi gửi `dryRun=false` thì mới xóa thật, và chỉ xóa ảnh không còn dùng (S94).

### BR-034 — Một logo cho cả shop
- Logo nằm ở Thông tin cửa hàng (`shop_profiles.data.logoId`). Khối Đầu trang, khối OA và tab Màu sắc sửa thẳng logo này. Vì logo thuộc hồ sơ, đổi là khách thấy ngay, không cần xuất bản.
- Khối còn logo riêng từ trước thì Portal báo, kèm nút "Dùng logo cửa hàng" (S101).

### BR-038 — Nhập và xuất CSV sản phẩm
- File xuất có 9 cột theo thứ tự: Tên sản phẩm, Danh mục, Giá bán, Giá gốc, Đơn vị, Nổi bật, Hiển thị, Thứ tự, Mô tả.
- Khi nhập:
  - tên cột không phân biệt hoa thường và dấu;
  - tự nhận dấu phân cách `;`, `,` hoặc tab;
  - tối đa **500 dòng** và 400.000 ký tự.
- Dòng khớp tên sản phẩm có sẵn (so sánh không dấu) thì **sửa**; không khớp thì **tạo mới**. Danh mục chưa có thì tạo.
- Mặc định chỉ xem trước (`apply = false`). Ghi thật theo kiểu **tất cả hoặc không gì**: có một lỗi thì không ghi dòng nào.
- Luật kiểm từng dòng dùng chung với form thêm/sửa. Tổng sản phẩm sau khi nhập không vượt hạn mức (BR-060).
- File mẫu: [mau/san-pham.csv](mau/san-pham.csv).

### BR-039 — Xóa danh mục
- Danh mục còn sản phẩm hoặc danh mục con thì không xóa được (`409 CATEGORY_IN_USE`). Phải chuyển các mục đó sang danh mục khác trước.

## 5. Đơn hàng

### BR-010 — Đặt đơn
- Khách gửi:
  - `clientRef`;
  - `items`: 1–50 dòng, mỗi dòng có `productId`, `variantId?`, số lượng 1–99;
  - `customer`: tên 1–80 ký tự, SĐT dạng `0xxxxxxxxx`, địa chỉ 5–300 ký tự;
  - `note?`: ≤ 500 ký tự;
  - `paymentMethod?`;
  - `expectedTotal`.
- **Giá do máy chủ tính** từ dữ liệu hiện tại. Tổng tính được khác `expectedTotal` thì trả `409 PRICE_CHANGED`; khách xem lại giỏ.
- Sản phẩm đã ẩn hoặc biến thể đã đổi thì trả `409 ITEM_UNAVAILABLE`, kèm danh sách mục lỗi.
- Gửi lại cùng `clientRef` thì nhận lại **đúng đơn đã tạo**, không tạo đơn thứ hai.
- Tên, giá và biến thể được **chụp vào `order_items`** lúc đặt. Sau đó sửa sản phẩm cũng không làm đổi đơn cũ.
- Xem lại đơn công khai (`GET /v1/public/orders/:clientRef`) không trả SĐT hay địa chỉ.

### BR-011 — Trạng thái đơn

| Từ | Sang được |
|---|---|
| `new` (Chờ xác nhận) | `confirmed`, `cancelled` |
| `confirmed` | `shipping`, `done`, `cancelled` |
| `shipping` | `done`, `cancelled` |
| `done`, `cancelled` | — (đã kết thúc) |

- Chuyển sai thì trả `409 INVALID_TRANSITION`, kèm câu nói rõ trạng thái hiện tại. Portal tải lại.
- Mọi vai trò đều đổi được trạng thái (BR-001).

### BR-012 — Cách thanh toán
- Mặc định là `cod`.
- `bank` chỉ nhận khi shop đã cài tài khoản nhận tiền. Chưa cài thì trả `409 PAYMENT_UNAVAILABLE`.

### BR-014 — Chống đặt đơn rác
- Giới hạn theo IP và theo SĐT như ở BR-054.
- Khách chưa đăng nhập (T4), nên SĐT là dấu hiệu duy nhất để chặn spam theo người.

### BR-017 — Trạng thái tiền của đơn
- Trạng thái tính từ `paid_amount` so với `total`: `unpaid` (0), `partial` (giữa 0 và tổng), `paid` (bằng tổng).
- `paid_amount` không bao giờ vượt `total` (ràng buộc DB). Phần chuyển dư ghi `OVERPAID` ở giao dịch (BR-013).

## 6. Chuyển khoản tự đối soát (SePay)

### BR-013 — Đối soát tiền vào tài khoản của shop
- Tiền đi **thẳng vào tài khoản của shop**. Nền tảng không giữ tiền (ADR-001 D3).
- Khách chuyển khoản với nội dung là **mã đơn bỏ gạch nối** (`DH7K3D2Q`). Mini App hiện QR VietQR đã điền sẵn số tiền và nội dung.
- Webhook SePay gọi `/v1/public/webhooks/sepay?merchantId=…` với header `Authorization: Apikey <khóa>`. Khóa sai thì trả 401.
- Mỗi giao dịch (`id` của SePay, theo từng tài khoản) chỉ ghi **một lần**. SePay gửi lặp thì không cộng hai lần.
- Giao dịch không khớp thì không tự gán vào đơn. API ghi lý do vào `review`, Portal hiện ở mục "Cần kiểm tra":

  | `review` | Khi nào |
  |---|---|
  | `UNMATCHED` | Nội dung không có mã đơn nào của shop |
  | `AMBIGUOUS` | Nội dung khớp nhiều mã đơn |
  | `OVERPAID` | Số tiền làm đơn vượt tổng (phần dư không cộng vào đơn) |
  | `ORDER_CLOSED` | Đơn đã hủy |
  | `OTHER_ACCOUNT` | Tiền vào tài khoản khác với tài khoản shop đã cài |

- Tiền khớp thì cộng vào `paid_amount` và đặt `paid_at` khi đủ. Có cài email thì sinh sự kiện `order_paid` (BR-016).
- Mới kiểm bằng webhook giả lập, chưa nối SePay thật (S40–S47, Q10).

## 7. Thông báo

### BR-015 — Báo trên Portal
- Portal đang mở kiểm tra đơn và lịch mới **20 giây một lần**. Có đơn hoặc lịch mới thì Portal hiện:
  - dải báo;
  - số đơn hoặc lịch chờ cạnh menu;
  - số đếm trên tên thẻ trình duyệt.
- Thông báo của trình duyệt bật ở trang Thông báo.

### BR-016 — Thư email cho shop
- Chủ shop tự nhập SMTP gửi thư: host, cổng `465` hoặc `587`, tài khoản, mật khẩu (Gmail dùng mật khẩu ứng dụng). Kèm tối đa **5 địa chỉ nhận**. Mật khẩu SMTP được mã hóa bằng `SECRET_KEY`; đổi khóa thì shop phải nhập lại.
- Chọn loại thư muốn nhận: đơn mới (`order_new`), đơn đã nhận đủ tiền (`order_paid`), lịch mới và nhắc lịch (`booking_new`, `booking_reminder`).
- Việc gửi chạy nền trong tiến trình API, chu kỳ `ALERT_INTERVAL_MS`. Gửi lỗi thì thử lại sau 1, 2, 4, 8 phút, tối đa 5 lần. Sự kiện quá 6 giờ thì bỏ.
- Mỗi cặp (đơn hoặc lịch, loại thư) chỉ sinh một sự kiện.
- Mới kiểm bằng cách in thư ra log (`MAIL_LOG=1`), chưa gửi thật (S48–S52).

## 8. Đặt lịch

### BR-020 — Cài đặt đặt lịch (OWNER/ADMIN)
- Bật hoặc tắt nhận lịch online. Tắt thì khách đặt nhận `409 BOOKING_UNAVAILABLE`.
- Các thông số:
  - ngày mở cửa (0–6, ít nhất 1 ngày);
  - giờ mở và giờ đóng (giờ đóng sau giờ mở);
  - bước giờ 15, 30 hoặc 60 phút;
  - đặt trước tối thiểu 0–10.080 phút;
  - nhận đặt trước tối đa 1–60 ngày;
  - nhắc trước 0–2.880 phút.
- Nhân viên: tối đa **30** người. Có nhân viên thì mỗi người nhận một lịch tại một thời điểm. Không khai nhân viên thì dùng **số khách cùng lúc** (1–50).
- Giờ tính theo Việt Nam (BR-052).

### BR-021 — Khách đặt lịch
- Khách chọn dịch vụ, ngày, giờ trống, nhân viên (nếu có), rồi nhập tên và SĐT; ghi chú ≤ 500 ký tự.
- `clientRef` chống trùng như đơn hàng.
- Lịch online mới ở trạng thái `new`.
- Giờ vừa hết chỗ thì trả `409 SLOT_TAKEN`. Dịch vụ không còn nhận đặt thì trả `409 SERVICE_UNAVAILABLE`.

### BR-022 — Shop tự thêm lịch
- Dùng khi khách gọi điện hoặc đến trực tiếp. `source = 'shop'`, lịch được **xác nhận ngay**, SĐT không bắt buộc.
- Không ràng giờ mở cửa, nhưng **vẫn chặn trùng chỗ** theo nhân viên hoặc số khách cùng lúc.

### BR-023 — Đổi giờ
- Chỉ đổi được lịch đang `new` hoặc `confirmed`; trạng thái khác thì trả `409 BOOKING_CLOSED`.
- Gửi kèm `previousStartsAt`. Lịch đã bị người khác đổi trước thì trả `409 BOOKING_CHANGED`.
- Mã lịch giữ nguyên; ghi `rescheduled_at`. **Khách không được báo** (chưa có kênh tới khách, T4).

### BR-024 — Thư nhắc lịch
- Thư lịch mới và thư nhắc gửi cho **shop**; khách chưa được nhắc (S54–S59).
- Lưu cài đặt đặt lịch hoặc cài đặt email thì thư nhắc của các lịch đã xác nhận sắp tới được **xếp lại** theo số phút nhắc mới.

### BR-025 — Tính giờ trống
- Ngày nhận đặt: từ hôm nay tới `maxDaysAhead`, chỉ những ngày mở cửa.
- Giờ bắt đầu cách nhau `stepMinutes`, tính từ giờ mở. Lịch phải **kết thúc trước giờ đóng** theo thời lượng dịch vụ, và bắt đầu sau `now + leadMinutes`.
- Một giờ còn chỗ khi số lịch chồng lên nó ít hơn sức chứa: theo nhân viên đã chọn, hoặc theo số nhân viên đang làm, hoặc theo `capacity`.
- Chỉ lịch `new` và `confirmed` chiếm chỗ. Lịch `done`, `no_show`, `cancelled` không chiếm chỗ.
- Mã thuần có test: `saas-api/src/bookings/slots.ts`.

### BR-026 — Chống đặt lịch rác
- Giới hạn theo IP như ở BR-054. Mỗi SĐT có tối đa **3 lịch sắp tới**; vượt thì trả `429 TOO_MANY_BOOKINGS`.

### BR-027 — Trạng thái lịch

| Từ | Sang được |
|---|---|
| `new` | `confirmed`, `cancelled` |
| `confirmed` | `done`, `no_show`, `cancelled` |
| `done`, `no_show`, `cancelled` | — |

- Chưa đến giờ hẹn thì không đánh dấu được `done` hay `no_show` (`409 TOO_EARLY`). Khách báo không đến trước giờ hẹn thì **hủy** lịch.
- Chuyển sai thì trả `409 INVALID_TRANSITION`.

## 9. Kho mẫu và bắt đầu

### BR-040 — Tạo shop từ mẫu
- Kho mẫu có 4 mẫu: `spa` (Mộc Hương Spa), `thoi-trang` (Nắng Boutique), `fnb` (Bếp Góc Phố), `sieu-thi-mini` (Chợ Xanh Mini). Xem không cần đăng nhập.
- **Dùng mẫu** tạo shop mới gồm giao diện, nội dung và **bản sao ảnh mẫu riêng** của shop đó. Khách chỉ thấy sau khi chủ shop **Xuất bản** (BR-030).
- Nội dung chép từ mẫu được đánh dấu. Khung "Các bước bắt đầu" đếm số mục mẫu chưa thay (`sampleLeft`).

### BR-041 — Các bước bắt đầu (OWNER/ADMIN)

| Bước | Xong khi | Bắt buộc |
|---|---|:-:|
| Thêm sản phẩm hoặc dịch vụ / Thay nội dung mẫu | Có ít nhất một sản phẩm hoặc dịch vụ, và `sampleLeft = 0` | ✓ |
| Bật đặt lịch | `booking_settings.enabled` | ✓ |
| Xuất bản Mini App | Đã có bản phát hành | ✓ |
| Thêm tài khoản nhận chuyển khoản | Có `payment_accounts` | tùy chọn |
| Bật email báo đơn và lịch mới | `alert_settings.enabled` | tùy chọn |

- Tiến độ chỉ đếm bước bắt buộc. Mục tùy chọn không làm khung bị kẹt ở trạng thái chưa xong.
- Ẩn hoặc hiện khung lưu ở DB (`setup_preferences.hidden`), nên áp dụng trên mọi thiết bị của shop.

### BR-042 — Cập nhật ảnh mẫu
- Shop tạo từ mẫu cũ có thể thay ảnh mẫu cũ bằng ảnh mẫu mới (OWNER/ADMIN). Công cụ chỉ nhận ra ảnh mẫu cũ có dấu nội dung khai trong `templates/replaced-images.ts`; ảnh shop tự tải lên không bị đụng tới (S102).

## 10. Gói, tài nguyên, Credit, hóa đơn

### BR-060 — Gói và hạn mức
- Mỗi shop có `plan_key`, mặc định `free` (Miễn phí). Giới hạn của gói Miễn phí:

  | Khóa | Giới hạn |
  |---|---|
  | `storage_bytes` | 200 MB |
  | `items.product` | 500 |
  | `items.banner`, `items.service`, `items.promotion`, `items.post`, `items.category` | 200 mỗi loại |
  | `items.branch` | 50 |

- Hạn mức thực tế bằng giới hạn của gói **cộng** các quyền lợi `entitlements` còn hạn cùng khóa.
- Vượt hạn mức khi tạo nội dung thì trả `422 LIMIT_REACHED`. Vượt dung lượng ảnh thì trả `413 QUOTA_EXCEEDED`.
- Role ứng dụng **không** tự ghi `entitlements` hay đổi gói được; chỉ đi qua hàm `claim_addon` hoặc quyền quản trị.

### BR-061 — Tiện ích

| Khóa | Tên | Cộng thêm | Giá |
|---|---|---|---|
| `storage-5gb` | +5 GB dung lượng | 5 GB | 149 Credit |
| `storage-30gb` | +30 GB dung lượng | 30 GB | 449 Credit |
| `storage-100gb` | +100 GB dung lượng | 100 GB | 899 Credit |
| `branch-1` | +1 chi nhánh | 1 | 499 Credit |
| `branch-5` | +5 chi nhánh | 5 | 1.499 Credit |
| `branch-20` | +20 chi nhánh | 20 | 4.999 Credit |

- Hiệu lực 12 tháng từ lúc mua.
- Mua (OWNER/ADMIN) thì **trừ Credit và cấp quyền lợi trong cùng một transaction**. Thiếu Credit thì trả `402 INSUFFICIENT_CREDIT` và không cấp gì. Khóa lạ hoặc tiện ích đã ngừng bán thì trả `404 ADDON_NOT_FOUND`.
- Nhiều lần mua chạy song song không làm số dư âm, vì ví bị khóa khi ghi.

### BR-062 — Hết hạn gói và khóa mềm
- `plan_expires_at` hết hạn thì mọi thao tác gắn `@BuilderWrite()` trả `402 PLAN_EXPIRED`. Các thao tác đó gồm:
  - lưu nháp, xuất bản, rollback;
  - thêm, sửa, xóa nội dung;
  - tải và xóa ảnh, dọn ảnh;
  - nhập CSV;
  - sửa Thông tin cửa hàng;
  - cập nhật ảnh mẫu.
- **Vẫn chạy:**
  - app khách và mọi route công khai;
  - đặt đơn, đặt lịch;
  - xử lý đơn và lịch;
  - xem mọi trang quản trị;
  - nhận tiện ích và nạp Credit.
- Portal: còn ≤ 30 ngày thì nhắc gia hạn. Hết hạn thì hộp đỏ hiện ở mọi trang và nói rõ app khách vẫn chạy. Các nút sửa bị tắt.
- Chưa có cách gia hạn gói (chưa có gói trả phí, xem [09-sau-pilot.md](09-sau-pilot.md)).

### BR-063 — Ví Credit
- **1 Credit = 1.000đ** (hàm `credit_vnd()`, đổi từ 1 Credit = 1đ ở migration 021).
- Mỗi shop có một ví với **mã nạp cố định** `NAP` + 10 ký tự hex. Số dư ≥ 0.
- Chưa xác minh email (BR-006) thì Portal **không hiện mã nạp** (`topupCode: null`), nên chưa nạp được.
- Nạp tiền:
  - shop chuyển khoản vào tài khoản **của nền tảng** (`PLATFORM_BANK_*`), nội dung chứa mã nạp;
  - webhook `sepay-platform` cộng Credit = số tiền ÷ 1.000, **làm tròn xuống**;
  - tiền dưới 1.000đ thì ghi `TOO_SMALL`, không cộng.
- Mã nạp so khớp không phân biệt hoa thường, bỏ qua ký tự chèn giữa.
- Giao dịch không khớp ví nào được đánh dấu `UNMATCHED`, `AMBIGUOUS`, `OTHER_ACCOUNT` hoặc `TOO_SMALL` để quản trị nền tảng xử lý (BR-066).
- **Hàm nạp tự kiểm khóa webhook** bằng dạng băm trong `platform_secrets`. Vì vậy chèn SQL vào ứng dụng cũng không tự cộng tiền được.
- **Sổ cái `credit_ledger` chỉ ghi thêm.** Trigger chặn UPDATE và DELETE. Mỗi dòng ghi `delta`, `balance_after`, loại (`topup`, `addon`, `adjust`), tham chiếu và ghi chú.
- Production chưa đặt `PLATFORM_BANK_*` thì **tắt nạp**. Local dùng tài khoản demo.

### BR-064 — Hóa đơn Credit
- Mỗi lần nạp thành công sinh một hóa đơn `PENDING`, gồm:
  - số Credit;
  - tổng tiền;
  - thuế suất VAT (`PLATFORM_VAT_RATE`, đã gồm trong tiền nạp);
  - tiền trước thuế và tiền thuế, với ràng buộc trước thuế + thuế = tổng.
- Thông tin người mua lấy từ **thông tin xuất hóa đơn** của shop (`billing_profiles`):
  - loại `company` bắt buộc mã số thuế 10 số, 10-3 hoặc 12 số;
  - loại `personal` không bắt buộc mã số thuế.
- Quản trị nền tảng **xuất hóa đơn tay** với ký hiệu, số (≤ 8 chữ số) và ngày. Cặp ký hiệu + số là duy nhất (`409 INVOICE_NO_TAKEN`). Xuất xong thì hóa đơn ở trạng thái `ISSUED`, không xuất lại được (`409 ALREADY_ISSUED`).
- Sửa hóa đơn đã xuất chỉ theo hai cách: **thay thế** (`REPLACED`) hoặc **điều chỉnh** (`CORRECTED`), kèm lý do. Số cũ lưu vào `invoice_revisions`; bảng này chỉ ghi thêm.
- Hóa đơn chờ quá **24 giờ** thì quản trị nền tảng nhận thư nhắc, và Portal hiện số đếm.
- Tích hợp hóa đơn điện tử để sau (S85).

### BR-065 — Nhắc hết hạn gói
- Nền tảng gửi thư cho shop có `plan_expires_at` ở ba mốc: trước **7 ngày**, trước **1 ngày**, và **khi đã hết hạn**. Mỗi mốc gửi một lần cho mỗi lần hết hạn. Thử lại khi lỗi.
- Thư gửi qua SMTP của nền tảng (`PLATFORM_SMTP_*`). Chưa cấu hình thì không gửi.

### BR-066 — Quản trị nền tảng
- Tài khoản quản trị thêm bằng script `pnpm --filter api platform-admin`, không có màn đăng ký. Người không phải quản trị gọi `/v1/platform/*` thì nhận `403 NOT_PLATFORM_ADMIN`.
- Giao dịch nạp chưa khớp được xử lý bằng một trong hai cách:
  - **gán cho ví** theo mã nạp (`ASSIGNED`): cộng Credit và sinh hóa đơn;
  - **đóng** với kết quả `REFUNDED` (đã hoàn tiền ngoài hệ thống) hoặc `IGNORED`.
- Mọi thao tác ghi của quản trị (gán, đóng, xuất và sửa hóa đơn) phải **nhập lại mật khẩu**.
- Mọi cách xử lý đều kèm ghi chú 1–300 ký tự, ghi người làm và thời điểm. Giao dịch đã xử lý thì không xử lý lại (`409 ALREADY_HANDLED`).
- Quản trị đọc được ví, giao dịch nạp, hóa đơn và shop của mọi tenant qua policy `platform_admin_read`. Quản trị **không** đọc được nội dung, đơn hay lịch của shop.

---

**Số còn trống theo nhóm:**
- Tài khoản: BR-018, BR-019.
- Đơn: BR-028, BR-029.
- Nội dung: BR-043 trở đi.
- Nền tảng chung: BR-055 trở đi.
- Gói và tiền: BR-067 trở đi.

Đã dùng: BR-001 → 017, 020 → 027, 030 → 042, 050 → 054, 060 → 066. Không dùng lại số.
