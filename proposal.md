# Proposal – Các cải tiến kỹ thuật S16/S19/S23/S24/S27/S29/S30

## Tổng quan
Tài liệu này mô tả lý do, phạm vi, và hướng giải quyết cho 7 issues được yêu cầu thực hiện trong sprint này.

---

## S16 – Zalo Mini App SDK bridge cho Runtime

**Vấn đề**: Runtime (`apps/runtime`) chạy bằng Vite trên trình duyệt web, không có Zalo SDK (`zmp-sdk`). Các nút "Quan tâm OA" và "Chat OA" chỉ hiện toast thay vì mở dialog Zalo thật.

**Giải pháp**: Tạo file `apps/runtime/src/zmp.ts` làm bridge adapter:
- Kiểm tra `window.zmp` tồn tại (khi chạy trong Zalo Mini App host).
- Nếu có: gọi `window.zmp.openOfficialAccountProfile()` / `window.zmp.openChatScreen()`.
- Nếu không (browser dev): hiện toast thông báo thân thiện.
- Không install package `zmp-sdk` vì chưa có App ID và build sẽ phức tạp.

**Lợi ích**: Runtime hoạt động trong cả browser dev và Zalo thật mà không cần build riêng.

---

## S19 – Cải thiện placeholder ảnh

**Vấn đề**: Component `<Media>` hiện dùng màu trơn khi không có `src`. Trông thô và không phân biệt được loại ảnh.

**Giải pháp**: Thay background màu trơn bằng gradient subtle (`--blk-muted` → lighter) + icon SVG ở giữa, có kích thước phù hợp theo `className` được truyền vào. Không thêm dependency mới.

---

## S23 – Media cleanup khi xóa content item

**Vấn đề**: `media.service.ts` lưu ảnh local disk. Khi content item (banner, sản phẩm…) bị xóa, ảnh vẫn nằm trên disk. Không có API liệt kê hoặc xóa ảnh không dùng.

**Giải pháp**:
1. Thêm `GET /v1/manage/media` để liệt kê ảnh của merchant (cần cho S27).
2. Thêm `DELETE /v1/manage/media/:mediaId` để xóa ảnh chủ động từ Portal.
3. Thêm `POST /v1/manage/media/cleanup` để xóa ảnh không còn được tham chiếu trong config/content (dry-run mode).
Không implement MinIO/S3 (scope riêng S04).

---

## S24 – Redis adapter interface cho BFF refresh lock

**Vấn đề**: `createRefresher()` trong `apps/portal/lib/bff.ts` dùng `Map<string, Promise>` in-process. Nếu Portal scale ra nhiều instance (PM2 cluster, container replicas), mỗi instance có map riêng → nhiều lần gọi API cùng lúc.

**Giải pháp**: Tách interface `RefreshLock` với hai implementation:
- `InMemoryLock`: dùng Map hiện tại (dev/single instance).
- `RedisLock` (stub): interface sẵn sàng, không implement thật vì chưa có Redis infra.
Chọn implementation qua env var `REFRESH_LOCK_BACKEND=memory|redis`.

---

## S27 – Image picker trong Builder thay vì nhập URL

**Vấn đề**: Fields `logoUrl`, `iconUrl` bị skip vì `ImageUrl` schema chỉ chấp nhận `^https://` trong khi API local dùng `http://localhost`. Người dùng không có cách upload ảnh cho shop header.

**Giải pháp**:
1. Tách `ImageUrl` schema thành `HttpsImageUrl` (strict, dùng cho external) và `MediaUrl` (accept cả http, dùng cho ảnh nội bộ).
2. Bỏ `logoUrl`/`iconUrl` khỏi `SKIP` set.
3. Thêm field type `image` trong `fields.tsx` với image picker modal: hiện danh sách ảnh đã upload, cho phép upload mới, và chọn.
4. Builder gọi `GET /v1/manage/media` (từ S23) để lấy danh sách ảnh.

---

## S29 – Thay HTML5 DnD bằng dnd-kit trong Builder

**Vấn đề**: `BlockList.tsx` dùng native HTML5 drag-and-drop. Không hoạt động trên thiết bị cảm ứng (mobile/tablet), không có animation khi kéo.

**Giải pháp**: Dùng `@dnd-kit/core` + `@dnd-kit/sortable`:
- Wrap list bằng `<DndContext>` + `<SortableContext>`.
- Mỗi block item thành `<SortableItem>` với `useSortable` hook.
- Giữ nguyên nút up/down để vẫn accessible qua bàn phím.
- Xóa toàn bộ `onDragStart/onDragOver/onDrop` native attributes.

---

## S30 – Cải thiện layout trang chi tiết sản phẩm

**Vấn đề**: `ProductDetail` trong `catalog.tsx` có layout đúng nhưng một số chi tiết UI cần cải thiện: gallery scroll, variant chips, nút mua hàng.

**Giải pháp**:
- Thêm dot indicator cho gallery nhiều ảnh (thay counter `1/3` → dots).
- Variant chip hiện stock nếu có (`product.variants[].stock`).
- Nút "Thêm vào giỏ" nằm trong `rt-buybar` ở bottom fixed (hiện đang ở `ProductScreen` ở runtime – kiểm tra consistency).
- Thêm badge "Hết hàng" khi `product.stock === 0`.

---

## Thứ tự thực hiện

| Thứ tự | Issue | Lý do |
|--------|-------|-------|
| 1 | S29  | Độc lập, cải thiện DX ngay |
| 2 | S23  | S27 cần API list media |
| 3 | S27  | Phụ thuộc S23 (API) |
| 4 | S16  | Độc lập, không ảnh hưởng packages |
| 5 | S24  | Refactor BFF, không break UI |
| 6 | S19  | CSS-only, dễ |
| 7 | S30  | UI polish cuối cùng |

---

# Proposal – S94: sửa API dọn ảnh và xóa ảnh (07/12/2026)

**Vấn đề** (xem `task.md` S94):
- `POST /v1/manage/media/cleanup` đọc cột không tồn tại (`apps.config`, `content_items.props`) nên luôn trả 500.
- Kể cả sửa tên cột, cleanup không dò bản đã phát hành (`app_releases.config`), logo cửa hàng (`shop_profiles.data.logoId`) và thư viện ảnh sản phẩm (`content_items.data.gallery`) nên có thể xóa ảnh mà Mini App của khách đang dùng.
- `DELETE /v1/manage/media/:id` với ảnh đang là ảnh chính của một mục nội dung vấp khóa ngoại → 500; ảnh đang dùng ở chỗ khác (logo, thư viện, nháp, bản phát hành) thì bị xóa, app khách mất ảnh.
- Ba route mới chưa có test.

**Giải pháp**:
1. Gom điều kiện "ảnh còn được dùng" về một chỗ trong `MediaService` (dùng lại câu SQL đang đúng của `sample-images.service.ts`: mục nội dung — ảnh chính và trong `data`; hồ sơ cửa hàng; bản nháp; mọi bản phát hành). `SampleImagesService` gọi lại hàm này, không giữ bản sao.
2. `DELETE media/:id`: không có (hoặc của shop khác) → 404; còn được dùng → 409 `MEDIA_IN_USE`; xóa dòng và kiểm "còn dùng" trong cùng một câu lệnh, xong mới xóa file.
3. `cleanup`: mặc định chỉ liệt kê (`dryRun`); `dryRun=false` xóa đúng các ảnh không còn dùng trong một câu lệnh, rồi xóa file; trả `{ orphans, deleted }` khớp với số dòng đã xóa thật.
4. Không đổi schema DB, không thêm thư viện.

**Test viết trước** (`apps/api/test/media-manage.int-spec.ts`): liệt kê chỉ thấy ảnh của mình; xóa ảnh rảnh → 204 và file mất; xóa ảnh đang dùng ở từng nơi (ảnh chính, thư viện, logo, bản nháp, bản đã phát hành) → 409; ảnh của shop khác → 404 và ảnh đó còn nguyên; STAFF không được xóa; dọn thử chỉ liệt kê, dọn thật chỉ xóa ảnh rảnh và không đụng shop khác.

**Ngoài phạm vi**: Portal chưa có nút dọn ảnh (chưa có giao diện gọi route này); chống tranh chấp tuyệt đối giữa lúc kiểm và lúc lưu nháp cùng lúc (khóa ngoại vẫn chặn trường hợp ảnh chính).

---

# Proposal – S95: test và sửa nhỏ cho S16, S19, S24, S27, S29, S30 (07/12/2026)

**Vấn đề**: 6 mục của đợt 07/12 không có test; đọc mã thấy hộp chọn ảnh thiếu `x-merchant-id` (400), không có CSS, nút lồng nhau; kéo thả không tôn trọng trạng thái khóa.

**Giải pháp**: viết test cho logic có sẵn trước (zmp, refresh-lock, MediaUrl, Media/ProductDetail); sửa `ImagePickerField` dùng `api()` + `useShop()`, thêm CSS hộp; tách `reorderById()` có tham số khóa và truyền `disabled` vào `useSortable`. Không đổi API, DB hay thư viện.

**Ngoài phạm vi**: lưu số tồn kho (S98), giới hạn host ảnh (S97), OA id cho cầu nối Zalo (S100), RedisLock (S24).

---

# Proposal – S101: một logo cho cả shop, mọi chỗ chọn ảnh dùng chung ô chọn ảnh (07/12/2026)

**Quyết định của chủ dự án (07/12):** giữ **logo cửa hàng** (Thông tin cửa hàng) làm logo duy nhất; dùng kiểu “ô chọn ảnh” (mở thư viện ảnh, tải lên, chọn) ở mọi chỗ thêm ảnh/gallery.

**Giải pháp**:
1. Tách hộp thư viện ảnh khỏi `ImagePickerField` thành `MediaLibraryDialog` dùng chung (tải được nhiều ảnh một lần), thêm `ImagePicker` (một ảnh) và `GalleryPicker` (nhiều ảnh, có giới hạn).
2. Khối Đầu trang và khối OA: bỏ ô logo riêng của khối khỏi form; hiện ô “Logo cửa hàng” sửa thẳng logo hồ sơ (`PUT /manage/profile`, khách thấy ngay, không cần Xuất bản), xem trước tải lại. Khối còn logo riêng cũ thì báo và có nút “Dùng logo cửa hàng” để gỡ. Tab Màu sắc dùng cùng ô này.
3. Thông tin cửa hàng: logo dùng `ImagePicker`. Nội dung (sản phẩm, dịch vụ, banner...): ảnh chính dùng `ImagePicker`, ảnh thêm dùng `GalleryPicker`.
4. Không đổi API, DB, schema hay runtime (runtime vẫn ưu tiên logo riêng nếu khối còn giữ).

**Test viết trước**: hàm thuần `addToGallery` (thêm, bỏ trùng, giới hạn), `profileWithLogo` (đặt/gỡ logo, bỏ `logoUrl` chỉ đọc); form khối Đầu trang và OA không còn ô `logoUrl`; khối Đầu trang không còn hộp “thêm logo ở Thông tin cửa hàng”.

---

# Proposal – S103 bước 3: đưa truy vấn DB ra khỏi 3 controller (07/12/2026)

**Quyết định của chủ dự án (07/12):** “Làm bước 3” của `docs/ke-hoach-cau-truc-thu-muc.md`.

**Vấn đề**: `profile.controller.ts`, `setup.controller.ts`, `public.controller.ts` gọi `DbService` và viết SQL ngay trong handler, trái `ARCHITECTURE_TEMPLATE.md` (handler chỉ nhận input → gọi service → trả kết quả) và lệch các feature khác (content, orders, bookings…).

**Giải pháp** (chỉ chuyển mã, không đổi hành vi, route, mã lỗi, SQL hay quyền):
1. `profile/profile.service.ts`: `get(merchantId)`, `put(merchantId, body)` (validate Zod, kiểm logo thuộc shop, upsert, gắn `logoUrl`).
2. `setup/setup.service.ts`: `status(merchantId)`, `setVisibility(merchantId, body)`.
3. `public/launch.service.ts`: `published(merchantId)`, `draft(merchantId, appId)` trả bản ghi; controller giữ kiểm `merchantId`, kiểm mã xem thử và ghép phản hồi.
4. Đăng ký 3 service trong `app.module.ts`.

**Test viết trước**: `src/common/controller-layering.spec.ts` đọc mọi `*.controller.ts`, khẳng định không controller nào import `DbService` (đỏ với 3 file hiện tại). Hành vi giữ nguyên được bảo đảm bằng test integration có sẵn: `profile`, `setup`, `preview-qr`, `tenant-isolation`, `app-config-lifecycle`, `media-manage`, `auth`, `plan-expiry`.

**Ngoài phạm vi**: Portal `features/` (bước 4); gom hàm đổi lỗi Zod lặp lại ở nhiều service (ghi Phát hiện nếu cần).

---

# Proposal – S103 bước 4: Portal chia theo nghiệp vụ `features/<feature>/` (07/12/2026)

**Quyết định của chủ dự án (07/12):** “Làm bước 4”.

**Vấn đề**: `apps/portal/components/` (29 file) và `lib/` (38 file mã) để phẳng theo lớp; tìm mọi thứ của một nghiệp vụ phải lục hai nơi. `ARCHITECTURE_TEMPLATE.md` mục 4: `features/<feature>/{components,lib}`, `components/ui/` dùng chung, `lib/` chỉ giữ phiên, proxy, client.

**Giải pháp** (chỉ chuyển file và sửa import, không đổi mã chạy):
- Dùng chung: `components/ui/` (ui, PasswordInput, ColorField, ProductBrand, IconButton, MediaLibrary), `components/layout/Shell.tsx`; `lib/` giữ client, bff, server, refresh-lock, csp, env-check, session-keys, dirty, useUnsaved, issues, forms, color, media-pick.
- Feature, tên trùng backend: auth, orders, payments, bookings, alerts, profile, setup, entitlements (Addons, Usage), wallet (+ billing), platform, templates (+ SampleImages), content, builder (backend là `apps`; giữ tên `builder` cho trùng route `/builder`), overview (trang Tổng quan, chỉ ghép).
- Đổi tên 2 file cho khỏi trùng: `templates/PhonePreview.tsx` → `TemplatePhone.tsx`; `lib/payments.spec.ts` (thực ra test `orders.ts`) → `features/orders/lib/payment-badge.spec.ts`.
- Script (ngoài repo) chuyển từng nhóm và viết lại import tương đối theo đường dẫn đã giải; mỗi nhóm chạy `tsc` + jest Portal.
- `tsconfig.json` thêm `features`; `jest.config.js` thêm `features/**/*.spec.ts`.

**Test**: test sẵn có của Portal (174) phải chạy đủ ở chỗ mới, cùng số lượng; thêm test đếm để không còn file mã nào ở gốc `components/` (chỉ thư mục `ui/`, `layout/`). Mở các trang trên trình duyệt sau khi chuyển.

**Ngoài phạm vi**: gỡ import chéo giữa feature (Shell đọc alerts/usage; Addons đọc wallet; Overview ghép builder/setup/templates): ghi Phát hiện; gom hàm đổi lỗi Zod của API.

---

# Proposal – S105: gốc dự án thành saas-api / saas-portal / saas-apps / saas-shared / saas-infra / saas-docs (07/12/2026)

**Quyết định của chủ dự án (07/12):** 5 thư mục `saas-portal`, `saas-apps`, `saas-api`, `saas-infra`, `saas-docs` (tài liệu chia nhỏ như `mẫu-docs/`); thêm `saas-shared/` cho 2 gói dùng chung; một repo, một pnpm workspace.

**Giải pháp**:
1. Chuyển nguyên thư mục: `apps/api`→`saas-api`, `apps/portal`→`saas-portal`, `apps/runtime`→`saas-apps` (tên gói vẫn `runtime`), `packages/*`→`saas-shared/*`, `infra`→`saas-infra`, `docs`→`saas-docs`. Sửa `pnpm-workspace.yaml`, 3 `tsconfig.json` (độ sâu), lệnh `dev` của API, `outputFileTracingRoot` của Portal; `pnpm install` dựng lại symlink.
2. Dockerfile, compose, `.gitignore`, `.dockerignore`, `.env.example` đổi đường dẫn. VPS không đụng; ghi hướng dẫn chuyển `.env`, `backups/` trong README triển khai.
3. `saas-docs/` phẳng: README (việc gì đọc file nào), AGENTS, 01-product, 02-rules, 03-data-model, 04-architecture, 05-api, 06-ui-web, ui-mobile, 07-runbook, 08-ke-hoach, decisions (ADR-001, ADR-002 cấu trúc thư mục), open-questions. Chỉ chuyển/tách nội dung có sẵn; bảng bảng DB và route sinh từ mã. README gốc rút gọn.
4. Sửa đường dẫn trong `CLAUDE.md`, `.kiro/`, `PROJECT_STRUCTURE.md`.

**Test**: 544 test giữ nguyên; quét import ra ngoài thư mục; 3 dev server chạy lại; mọi `COPY`/`dockerfile:` tồn tại; 0 link md hỏng. Sao lưu `tar` trước khi chuyển (scratchpad).

**Ngoài phạm vi**: tách repo git; VPS; `mẫu-docs/` (tài liệu tham chiếu của chủ dự án, không đụng).

---

# Proposal – T5: 2FA bắt buộc với OWNER (S15) và quản lý thành viên (S14) (08/12/2026)

**Quyết định của chủ dự án (08/12):** "Bắt đầu T5".

**Vấn đề**: chủ shop chỉ có mật khẩu (lộ mật khẩu là mất shop, ví Credit, tài khoản nhận tiền); thành viên chỉ thêm được bằng script.

**Giải pháp**
1. **Migration 024** `two_factor_members.sql`:
   - `users`: `totp_secret_enc`, `totp_pending_enc` (mã hóa bằng `SecretBox`, khóa riêng dẫn xuất từ `SECRET_KEY`), `totp_enabled_at`, `totp_last_step` (chặn dùng lại mã).
   - `recovery_codes` (8 mã dự phòng/tài khoản, chỉ lưu băm, dùng một lần): bảng xác thực toàn cục như `account_tokens`.
   - `merchant_invites` (email, vai trò, mã băm, hạn 7 ngày, chấp nhận / thu hồi), RLS `merchant_isolation`; hàm SECURITY DEFINER tra lời mời theo mã băm (lúc chấp nhận chưa biết shop).
   - `security_events` (nhật ký chỉ thêm: bật/tắt 2FA, tạo lại mã dự phòng, mời, chấp nhận, đổi vai trò, gỡ thành viên). RLS: đọc theo shop hoặc theo chính người dùng; `saas_app` chỉ có SELECT, INSERT.
2. **2FA (chép có chọn lọc `totp.ts` của PNTicket: base32, HOTP/TOTP RFC 6238 ±1 bước, `otpauth://`)**:
   - `POST v1/auth/2fa/setup` → `{secret, otpauthUri}`; `POST v1/auth/2fa/enable {code}` → `{recoveryCodes}` (hiện một lần), thu hồi các phiên khác, gửi thư báo; `POST v1/auth/2fa/disable {password, code}`; `POST v1/auth/2fa/recovery-codes {password, code}` tạo lại mã.
   - Đăng nhập: tài khoản bật 2FA mà thiếu `otp` → `401 OTP_REQUIRED` (mật khẩu đúng); mã sai tính như đăng nhập sai (cùng bộ đếm IP + email và khóa tài khoản). `otp` nhận mã 6 số hoặc mã dự phòng.
   - **Bắt buộc với OWNER**: `AuthGuard` chặn mọi request **không phải GET** của route `@MerchantRoles` khi người gọi là OWNER của shop đó mà chưa bật 2FA → `403 TWO_FACTOR_SETUP_REQUIRED`. Xem vẫn được; các route `/v1/auth/2fa/*` không bị chặn. Tùy chọn `requireOwnerTwoFactor` (mặc định bật; test cũ tắt, test mới bật).
   - `auth/me` thêm `twoFactorEnabled`.
3. **Thành viên** (`v1/manage/members`):
   - `GET` (OWNER, ADMIN): thành viên + lời mời đang chờ.
   - `POST invites {email, role}`: OWNER mời mọi vai trò, ADMIN chỉ mời STAFF; đã là thành viên → 409; mời lại cùng email thì hủy lời mời cũ; gửi thư bằng SMTP nền tảng (giới hạn thư theo IP/email như T2).
   - `DELETE invites/:id`; `PUT :userId {role}` (OWNER); `DELETE :userId` (OWNER gỡ mọi người, ADMIN gỡ STAFF, ai cũng tự rời được).
   - Không gỡ hay hạ vai trò **OWNER cuối cùng** (khóa các dòng thành viên của shop trong giao dịch).
   - Chấp nhận: `POST v1/auth/invites/preview {token}` (không cần đăng nhập: tên shop, email, vai trò), `POST v1/auth/invites/accept {token}` (đã đăng nhập, email phải trùng email lời mời; coi email đã xác minh), đăng ký kèm `inviteToken` thì không tạo shop mới mà vào shop được mời.
4. **Portal**: bước nhập mã ở trang đăng nhập; trang `/account` (bật/tắt 2FA có QR, mã dự phòng); dải nhắc OWNER chưa bật 2FA; trang `/members`; trang `/invite` (xem lời mời → đăng nhập hoặc đăng ký → vào shop). BFF thêm các đường `auth/2fa/*`, `auth/invites/*`.

**Test**: unit TOTP (vector RFC 6238); integration: đăng nhập cần mã, mã sai bị đếm và khóa, dùng lại mã cũ bị từ chối, mã dự phòng dùng hai lần bị từ chối, OWNER chưa bật 2FA bị chặn ghi nhưng vẫn đọc, ADMIN/STAFF không bị chặn; mời/chấp nhận/đăng ký qua lời mời, sai email, hết hạn, thu hồi; quyền ADMIN/STAFF; OWNER cuối cùng; **test chéo tenant** (shop A không xem, mời, sửa, gỡ được thành viên shop B; mã lời mời shop B không đọc được qua RLS). Typecheck và test cả 5 gói; kiểm trên Browser pane.

**Ngoài phạm vi**: 2FA qua SMS/email; bắt buộc 2FA cho ADMIN; chuyển quyền sở hữu qua email xác nhận.

# Proposal – T6: bản nháp Điều khoản dịch vụ và Chính sách dữ liệu (9.3, S36) (08/12/2026)

**Bối cảnh**: chủ dự án chốt chỉ phát hành trong Zalo (~15/12). Mini App thu họ tên, SĐT, địa chỉ khách (đơn, lịch hẹn), nên cần chính sách dữ liệu theo Nghị định 13/2023 trước khi khách dùng. Zalo cấm điều hướng ra website ngoài (P1 Đ.8.2(j)), nên chính sách phải hiện **ngay trong Mini App**.

**Kế hoạch**:
1. Một nguồn văn bản: `saas-shared/schema/src/legal.ts` xuất `TERMS` (cho chủ shop) và `PRIVACY` (cho khách của shop), dạng `{ title, version, updated, sections[] }`, đánh dấu **"Bản nháp — chưa có giá trị pháp lý"**. Chỗ cần chủ dự án điền (tên pháp nhân, địa chỉ, email hỗ trợ, nơi đặt máy chủ) để trong ngoặc vuông.
2. Nội dung chỉ mô tả đúng hệ thống hiện tại (đối chiếu `03-data-model.md`): dữ liệu gì, ai kiểm soát (shop) và ai xử lý (nền tảng), lưu ở đâu, sao lưu 14 ngày, chưa có tự xóa, yêu cầu xóa xử lý thủ công.
3. Portal: trang công khai `/dieu-khoan` và `/chinh-sach-du-lieu`; câu "Bằng việc đăng ký, bạn đồng ý…" kèm liên kết ở 3 form đăng ký (`/login`, Kho mẫu, `/invite`).
4. Mini App: mục "Chính sách dữ liệu" trong trang Cá nhân, mở trang trong app; câu đồng ý kèm liên kết dưới nút Đặt hàng và Đặt lịch.
5. Không lưu thời điểm đồng ý trong đợt này (cần migration và đổi API đăng ký); ghi phát hiện để chủ dự án quyết.

**Kiểm tra**: test cho `legal.ts` (có dấu bản nháp, không trùng tiêu đề mục), typecheck, test toàn bộ; Browser pane xem 2 trang Portal và trang trong Mini App.

# Proposal – T4 phần làm trước App ID: dùng `zmp-sdk` thật, mã OA, nút back (S16, S100) (08/12/2026)

**Bối cảnh**: chỉ phát hành trong Zalo. Cầu nối hiện tại (`saas-apps/src/zmp.ts`) gọi `window.zmp.openOfficialAccountProfile`/`openChatScreen`, là tên đoán, không có trong SDK; `followOA()` không truyền mã OA; điều hướng trong app là ngăn xếp trong bộ nhớ nên nút back của Zalo (gọi lịch sử trình duyệt) sẽ thoát app thay vì lùi một màn.

**Đã kiểm trong `zmp-sdk@2.54.0` (gói của tài khoản `zalominiapp` trên npm, đọc `index.d.ts` và mã)**: `followOA({ id })`, `openChat({ type: 'oa', id, message? })` đều cần mã OA và chỉ chạy trong Zalo; `getRouteParams()` chỉ đọc query của URL, nên `?merchantId=` trong deeplink `zalo.me/s/<AppID>/?merchantId=…` đọc bằng `location.search` như hiện nay là đúng; SDK nhận diện Zalo qua user agent chứa `zalo`.

**Kế hoạch**:
1. Cài `zmp-sdk@2.54.0`. `zmp.ts` gọi `followOA`, `openChat` thật qua `import('zmp-sdk/apis')` lúc cần (trình duyệt thường không tải SDK; test tiêm SDK giả). Kết quả: `ok`, `not_in_zalo`, `no_oa` (shop chưa nhập mã OA), `sdk_error`. Câu báo theo từng lý do, không còn hiện "Trong Zalo, nút này…" khi đang ở trong Zalo.
2. Mã OA: thêm `zaloOaId` (chuỗi số) vào `ShopProfile` (`shop_profiles.data` là jsonb, không cần migration); ô nhập ở Portal "Thông tin cửa hàng"; Public API trả kèm hồ sơ như các trường khác; runtime truyền mã vào cầu nối.
3. Nút back: giữ một mục "chặn" trong lịch sử trình duyệt khi đang ở màn con; `popstate` thì lùi một màn trong app; về Trang chủ thì bỏ mục chặn để back lần nữa thoát app. Logic thuần trong `history.ts`, có test.
4. Mã shop lúc build cho mô hình A (ADR-001 D1b): `VITE_MERCHANT_ID` dùng khi URL không có `merchantId`.

**Không làm lúc này**: `zmp deploy`, `app-config.json` (cần App ID); đăng nhập khách và màn xin đồng ý lấy SĐT (3.4).

**Kiểm tra**: test cầu nối, lịch sử, hồ sơ; typecheck, test toàn bộ; Browser pane: nút back trình duyệt lùi đúng màn, nút OA ngoài Zalo báo đúng, Portal lưu mã OA.

# Proposal – Triển khai bản mới lên VPS dùng chung, tách SaaS khỏi mạng PNTicket (S92, S113) (08/12/2026)

**Bối cảnh.** Chủ dự án giữ VPS `157.10.200.117` dùng chung, sau này mở rộng mới tách VPS riêng. Trên VPS, Caddy đã được tách khỏi PNTicket thành `~/edge` (Caddy dùng chung, mỗi site một file `conf/sites/*.caddy`, có `saas-miniapp.caddy`). Còn lại: container SaaS vẫn vào mạng `pnticket_edge` của PNTicket; bản đang chạy là của 06/12 (thiếu T5, T6, zmp-sdk, migration 024); `security_headers` của edge gắn `X-Frame-Options: DENY` cho `app-saas` nên khung xem trước trong Builder bị chặn (S113).

**Việc làm.**
1. Repo: `saas-infra/deploy/edge-site.caddy` = bản chuẩn của `~/edge/conf/sites/saas-miniapp.caddy` (thay `shared-proxy.Caddyfile`). Khối `app-saas` không dùng `security_headers`; đặt HSTS, nosniff, Referrer-Policy và `Content-Security-Policy: frame-ancestors <Portal>` để chỉ Portal nhúng được.
2. `compose.shared.yml`, `env.example`: mạng mặc định `edge`; ghi chú cách cập nhật.
3. Build 3 ảnh `linux/amd64` trên máy local, `docker save | ssh docker load`; chép compose mới; đổi `SHARED_PROXY_NETWORK=edge` trong `.env` VPS (không in giá trị khác).
4. `docker compose -f compose.yml -f compose.shared.yml up -d --no-build`: migrate 024 chạy trước, rồi api/portal/runtime. Gỡ SaaS khỏi `pnticket_edge`.
5. Edge: chỉ sửa `conf/sites/saas-miniapp.caddy`, `caddy validate` rồi `caddy reload` (reload không ngắt kết nối). Không đụng file site khác, container PNTicket, WordPress, san-deal.

**Kiểm tra.** `docker compose ps` healthy; `migrate` thoát 0 với 24 migration; `api-saas/health/ready`; Portal `/login` 200 có CSP; `app-saas` không còn `X-Frame-Options`, có `frame-ancestors`; PNTicket (`api`, `dashboard`) vẫn trả lời như trước; RAM còn trống.

**Hoàn tác.** Ảnh cũ giữ tag `prev`; file site cũ giữ bản `.bak`; đổi `SHARED_PROXY_NETWORK` về `pnticket_edge` rồi `up -d`.

# Proposal – 2FA tùy chọn, bật/tắt ở trang Cài đặt (BR-070) (08/12/2026)

**Yêu cầu chủ dự án (08/12).** 2FA nằm ở trang Cài đặt (sau khi đăng nhập), có công tắc bật/tắt; ai không muốn nhập mã mỗi lần đăng nhập thì tắt. Thay luật T5 "chủ shop bắt buộc 2FA".

**Việc làm.**
1. API: bỏ `requireOwnerTwoFactor` và lỗi `403 TWO_FACTOR_SETUP_REQUIRED` trong `auth.guard.ts`; giữ nguyên bật, tắt (cần mật khẩu + mã), mã dự phòng, thư báo, nhật ký bảo mật.
2. Portal: `/account` đổi tiêu đề thành "Cài đặt", thêm lối "Cài đặt" ở chân thanh bên; `TwoFactorSettings` dùng công tắc (`role="switch"`): bật thì hiện các bước quét QR, tắt thì hỏi mật khẩu + mã. Bỏ dải vàng nhắc chủ shop và việc khóa nút sửa khi chưa bật 2FA (`Shell.tsx`).
3. Test: sửa `two-factor.int-spec` (OWNER chưa bật 2FA ghi được; bật/tắt vẫn đúng).
4. Docs: BR-070, `05-api.md` (bỏ mã lỗi), `06-ui-web.md`, `04-architecture.md`, `07-runbook.md`, `01-product.md`, `08-pilot.md`.

**Rủi ro.** Tài khoản chủ shop bị lộ mật khẩu thì không còn lớp chặn thứ hai nếu họ tắt; ghi vào Phát hiện mới để chủ dự án biết.

# Proposal – Portal: gom sidebar theo việc và gọn Tổng quan (S117) (08/12/2026)

**Yêu cầu chủ dự án (08/12).** Sửa UI portal-dashboard cho gọn gàng. Chủ dự án chọn hướng **A + C** (wireframe đã trình): A là sidebar nhóm theo việc, C là Tổng quan gọn.

**Việc làm.**
1. **A (Shell.tsx):** nhóm 19 mục menu theo việc (Bán hàng, Nội dung, Giao diện, Cửa hàng, Tài khoản, Quản trị). Tên và đường dẫn mục không đổi; đếm đơn/lịch chờ giữ nguyên. Mobile vẫn cuộn ngang.
2. **C (Overview.tsx):** bỏ form "Giao diện cơ bản" (màu, tên, khẩu hiệu) khỏi Tổng quan vì Giao diện đã có "Màu chính" (Settings) và Đầu trang đã có tên, khẩu hiệu (block editor). Thay bằng một dòng dẫn sang Giao diện. Bỏ state `look`, `saveLook`, `useUnsaved` của form đó; `unsaved` luôn false.
3. Không đổi API, schema, test hành vi. Không đổi tên mục menu.

**Kiểm tra.** typecheck portal; `pnpm --filter` test portal; mở Tổng quan và Giao diện trên Browser pane (localhost), xác nhận sidebar nhóm, Tổng quan không còn form, Giao diện vẫn đổi được màu và tên.

**Rủi ro.** Người dùng quen tìm màu/tên ở Tổng quan phải sang Giao diện; dòng dẫn giải quyết việc này. Phải kiểm tra header block trong Giao diện có ô Tên hiển thị và Khẩu hiệu.

**Hoàn tác.** git không dùng ở repo này; giữ bản sao `Shell.tsx` và `Overview.tsx` trước khi sửa ở scratchpad.

# Proposal – Portal: hướng B, thanh trên ngang và rail icon (S118) (08/12/2026)

**Yêu cầu chủ dự án (08/12).** Làm hướng B (wireframe đã trình): thanh trên ngang, sidebar thu gọn thành cột icon, trang chia hai cột (form trái, xem thử phải). Hướng A + C (S117) đã xong, nay đổi lớp vỏ.

**Việc làm.**
1. **Shell.tsx:** tách vỏ thành thanh trên (`header.topbar`: thương hiệu, chọn cửa hàng, tên người dùng, Cài đặt, Đăng xuất) và cột icon (`aside.side`, 64px) cạnh vùng nội dung. Mỗi mục có icon (`components/ui/NavIcon.tsx`), nhãn chữ ẩn trên màn rộng và hiện khi rê chuột (tooltip bên phải); số đếm chờ xử lý nằm ở góc icon. Tên nhóm còn cho trình đọc màn hình (sr-only).
2. **globals.css:** lưới `topbar / rail + main`; tooltip bên phải cho rail; dưới 720px, rail thành hàng ngang cuộn có nhãn chữ.
3. **Hai cột:** Tổng quan và Giao diện đã là hai cột (form/khối trái, xem thử phải 390px), giữ nguyên. Không đổi các trang khác.
4. Không đổi API, schema, đường dẫn hay tên mục menu.

**Kiểm tra.** tsc saas-portal; jest saas-portal (180 kỳ vọng); Browser pane desktop (rail, tooltip, badge, topbar) và mobile 375px.

**Rủi ro.** Rail chỉ có icon, người mới phải rê chuột để biết tên mục; đã bù bằng tooltip và nhãn trên mobile. Icon vẽ tay, cần kiểm bằng mắt.

**Hoàn tác.** Bản sao trước sửa ở scratchpad `s117/` (Shell.tsx, globals.css).

# Proposal – Portal: bố cục theo PNTicket (sidebar kính nổi, topbar kính) (S123) (08/12/2026)

**Yêu cầu chủ dự án (08/12).** Chưa đồng ý bố cục hiện tại; muốn giống dashboard PNTicket (`PhongNhungTicket/Dashboard-admin/next-dashboard`, đọc chỉ để tham khảo). **Chọn:** chỉ đổi bố cục, giữ bảng màu sáng; viết lại trong portal, không chép file PNTicket (CLAUDE.md: mã PNTicket chỉ sao chép có chọn lọc).

**Việc làm.**
1. **Sidebar nổi bên trái:** panel kính (bo 16px, cách mép 12px), rộng 232px, thu gọn còn 68px (nút thu gọn ở đầu menu; nhớ lựa chọn trong `localStorage`). Mục nhóm có tiêu đề chữ hoa nhỏ (Bán hàng, Nội dung, Giao diện, Cửa hàng, Tài khoản & gói, Quản trị). Cuối menu: tên, email, vai trò, Cài đặt, Đăng xuất.
2. **Topbar nổi:** panel kính dính trên đầu vùng nội dung; trái là tiêu đề trang (lấy theo đường dẫn), phải là chọn cửa hàng. Bỏ tên người dùng và nút Cài đặt/Đăng xuất khỏi topbar (đã chuyển xuống sidebar).
3. **Nội dung:** lề trái theo độ rộng sidebar; thu gọn thì lề theo 68px.
4. **Điện thoại (dưới 720px):** giữ hàng ngang cuộn có nhãn chữ như S118; không dùng sidebar nổi.
5. Không đổi API, đường dẫn, tên mục, không thêm ô tìm kiếm (chưa có backend), không thêm chuông thông báo (đã có mục Thông báo).

**Kiểm tra.** tsc saas-portal; jest (180 kỳ vọng); Browser pane desktop (mở/thu gọn sidebar, tiêu đề topbar, đổi cửa hàng) và mobile 375px.

**Rủi ro.** Sidebar cố định dễ che nội dung ở màn hẹp; đã xử lý bằng chế độ điện thoại. Màu giữ nguyên nên khác PNTicket (tối) về màu sắc; nếu cần tối thì làm bước riêng (S124).

**Hoàn tác.** Bản sao trước sửa ở scratchpad `s123/`.

# Proposal – S126: Portal: chép UI/UX bố cục Dashboard-admin PNTicket (08/12/2026)

Chủ dự án: "Chỉ copy UI UX sang cho đúng layout thôi". Chỉ chép giao diện và cách dùng của khung trang PNTicket (`next-dashboard/src/components/live/shell.tsx`, `globals.css` khối `.pn-shell`, `.pn-sidebar`, `.pn-topbar`, `.pn-nav-*`, `.pn-bottom-nav`). Không chép logic nghiệp vụ PNTicket (chuông ảnh chuyển khoản, tìm nhanh ⌘K, kiểm phiên, đổi theme). Giữ bảng màu sáng của Portal (S119) và font hệ thống (S121).

- Sidebar kính nổi 260px, thu gọn 84px, cách mép 16px, bo 22px; nút thu gọn tròn 30px nằm trên mép phải sidebar, mũi tên xoay; phím `[` để thu gọn.
- Đầu sidebar: dấu cửa hàng (chữ cái đầu) + tên cửa hàng + "Mini App Portal". Nhóm menu chữ hoa nhỏ; mục cao 44px, icon tô màu chính khi đang chọn; số chờ thu thành chấm khi thu gọn.
- Chân sidebar: avatar chữ cái, tên, vai trò; nút Đăng xuất nền đỏ nhạt. "Cài đặt" thành mục menu trong nhóm "Tài khoản & gói".
- Nhãn nổi khi thu gọn render qua portal (`position: fixed` trên `body`) để menu vẫn cuộn được ở màn hình thấp (xử lý phần còn lại của S122).
- Topbar kính sticky: đường dẫn nhóm › trang + ngày giờ Việt Nam; bên phải chọn cửa hàng và menu tài khoản (Cài đặt, Đăng xuất).
- Dưới 1024px: ẩn sidebar; topbar có nút mở menu dạng ngăn trượt; thanh điều hướng dưới (Tổng quan, Đơn hàng, Lịch hẹn, Giao diện, Thêm).
- Nội dung rộng tối đa 1536px; chân trang "tên cửa hàng · Giờ Việt Nam (UTC+7)".
- Kiểm: tsc, jest portal, Browser pane desktop (mở/thu gọn, nhãn nổi), mobile (ngăn trượt, thanh dưới), 19 route không tràn ngang.

# Proposal – S128: Portal: một `layout.tsx` chung bọc Shell (route group `app/(admin)`) (08/12/2026)

Chủ dự án duyệt (08/12): "Duyệt, làm đi" (đổi cấu trúc thư mục `saas-portal/app`, ADR-002).

- Chuyển 15 trang quản trị vào `saas-portal/app/(admin)/`: `page.tsx` (/), `account`, `addons`, `alerts`, `bookings`, `builder`, `content/[kind]`, `members`, `orders`, `payments`, `platform/{invoices,topups}`, `profile`, `usage`, `wallet`. URL không đổi (route group không vào đường dẫn).
- Thêm `app/(admin)/layout.tsx` bọc `<Shell>` một lần; bỏ `<Shell>` trong từng `page.tsx`, sửa đường import tương đối (sâu thêm một cấp).
- Trang công khai và đăng nhập giữ nguyên chỗ: `login`, `forgot-password`, `reset-password`, `verify-email`, `invite`, `mau`, `dieu-khoan`, `chinh-sach-du-lieu`, `api`.
- Shell không còn bị dựng lại mỗi lần chuyển trang, nên gỡ bộ nhớ tạm `kept` của S127; giữ cách xử lý lỗi: tải `auth/me` lỗi sau khi đã có tài khoản thì giữ khung. Dải "flash" (sau khi tạo shop) tự ẩn khi chuyển trang như trước.
- Thêm test cấu trúc: mọi `page.tsx` trong `(admin)` không tự bọc `<Shell>`, trang ngoài `(admin)` không dùng Shell.
- Cập nhật `PROJECT_STRUCTURE.md`, `saas-docs/06-ui-web.md`, ADR-002 trong `saas-docs/decisions.md`.
- Kiểm: tsc, jest, `next build`, Browser pane: chuyển trang không mất khung, API tắt giữa chừng vẫn còn khung, 21 route 200.

## [S130] Menu chọn cửa hàng tự dựng - 2026-12-08
- Thay `<select>` gốc trên topbar (`Shell.tsx`) bằng nút + listbox tự dựng theo kiểu menu tài khoản; giữ `confirmLeave()`, `portal.shop`.
- Tên trùng thì thêm dòng phụ (vai trò, 4 ký tự cuối mã); một shop thì hiện tên tĩnh.
- Thêm luật mục 2.2 vào `saas-docs/06-ui-web.md`. Kiểm: tsc, jest, browser (chuột, bàn phím, 375px).

## [S132] Chân thanh bên: nút tài khoản mở menu (kiểu ChatGPT) - 2026-12-09
- Thay khối "avatar + tên + nút Đăng xuất" cuối thanh bên bằng một hàng bấm được (avatar, tên, vai trò, mũi tên). Bấm mở menu nổi phía trên: đầu menu có avatar, tên, email, vai trò; mục Cài đặt, ngăn cách, Đăng xuất (đỏ).
- Thu gọn (rail): chỉ còn avatar, menu mở sang phải. Ngăn trượt (dưới 1024px): menu mở phía trên như bản rộng.
- Dùng lại class `account__*` của menu topbar; thêm `.side-account*` cho hàng bấm và vị trí menu. Esc, bấm ngoài, đổi trang thì đóng; trả focus về nút.
- Kiểm: tsc, jest, browser (rộng, thu gọn, 375px).

## [S133] Trang "Đang phát triển" theo mẫu builder.miniapp.vn - 2026-12-09
- Lý do (chủ dự án): các trang này cần có mặt để phát hành web app, nên chưa làm xong thì hiện banner thân thiện + "Đang phát triển", không ẩn khỏi menu.
- Nguồn danh sách: `saas-docs/01-product.md` A.1 (22 trang hệ thống và hạng mục add-on của mẫu) trừ phần Portal đã có. Chọn 10 trang: Khách hàng, Thẻ thành viên, Tiếp thị liên kết, Phản ánh của khách, Bảo hành điện tử, Khảo sát, Lấy số thứ tự, MiniChat, MiniGame, Tên miền riêng.
- Mã: `features/coming-soon/lib/catalog.ts` (danh mục thuần + spec), `features/coming-soon/components/ComingSoon.tsx` (banner), route động `app/(admin)/[feature]/page.tsx` (slug lạ thì `notFound()`), nhóm menu **Sắp ra mắt** trong `Shell.tsx`, icon trong `NavIcon`.
- Kiểm: tsc, jest (spec catalog), browser (menu, từng trang, 404, thu gọn, 375px).

## [S135] Menu tài khoản gọn hơn theo ChatGPT - 2026-12-09
- Thêm vào popup: Ví Credit, Tài nguyên, Thông tin cửa hàng (hai mục quản lý chỉ cho OWNER/ADMIN), Trợ giúp (bung ra Điều khoản dịch vụ, Chính sách dữ liệu). Gộp ruột hai menu (chân thanh bên, topbar) vào `AccountMenuBody`.

## [0.3] Khởi tạo git + GitHub Actions CI - 2026-12-09

**Bối cảnh.** Chủ dự án đã tạo repo `https://github.com/dinhxuanhieu97/Project-mini-app.git` (public, trống). Local chưa `git init`. Quy ước nhánh mới: `hieu_feature-<tên-tính-năng>`, **không chứa chữ "claude"** (bắt buộc) — khác với mẫu `hieufeature_<tên>` cũ trong `CLAUDE.md`; sẽ sửa `CLAUDE.md` theo quy tắc mới này sau khi chủ dự án xác nhận (tránh làm theo một bên khi quy tắc lệch mã thật).

**Việc làm.**
1. `git init`, `.gitignore` đã có sẵn (loại `node_modules/`, `.env*`, `dist/`, `.next/`, backup…) — rà lại không có file bí mật nào lọt (đã quét, không thấy `.env`, `.pem`, `.key`, `id_rsa*`, `*credentials*`, `*secret*` ngoài `node_modules`).
2. Commit đầu tiên = toàn bộ mã nguồn hiện có, đẩy thẳng lên nhánh `main` (bootstrap, repo đang trống nên không qua PR).
3. Thêm `.github/workflows/ci.yml`, chạy trên `pull_request` (base `main`) và `push` nhánh `main`:
   - Job **test**: Node 24 (theo `.nvmrc`), pnpm 10.28.0 (corepack), dịch vụ Postgres 16 trong container CI, `pnpm install --frozen-lockfile`, `pnpm db:setup` (role `saas_app` + 2 DB, trỏ `DATABASE_URL`/`DATABASE_ADMIN_URL` vào service Postgres bằng superuser `postgres/postgres`), `pnpm typecheck`, `pnpm test`. Không cần secret: test API dùng giá trị test cứng trong `test/helpers.ts`, không đụng `.env` thật.
   - Job **docker-build** (song song, không phụ thuộc job test): `docker build` 3 ảnh `api`, `portal`, `runtime` (build từ gốc repo theo đúng cách `saas-infra/docker/*.Dockerfile` đã ghi, `runtime` cần `--build-arg VITE_API_URL` giả) — **chỉ kiểm ảnh dựng được, không push registry, không deploy**.
4. **Không** thêm bước deploy tự động lên VPS trong lần này. `saas-infra/deploy/README.md` vẫn là cách triển khai tay hiện tại. Nếu sau này cần deploy tự động (GitOps/SSH), làm ở proposal riêng với cổng xác nhận thủ công trước khi chạy ở production (đúng ràng buộc "không tự triển khai production khi chưa được duyệt").
5. Commit workflow này trên nhánh `hieu_feature-ci-cd-pipeline`, mở Pull Request vào `main` để CI tự chạy và hiện kết quả trên PR (không tự merge — chủ dự án bấm merge).
6. Cập nhật `task.md` 0.3 từ "hoãn" sang hoàn tất sau khi CI chạy xanh; nếu chủ dự án xác nhận quy ước nhánh mới, sửa dòng nhánh trong `CLAUDE.md`.

**Kiểm tra.** Xem run trên tab Actions của GitHub: job `test` xanh (migrate + typecheck + toàn bộ test 5 package), job `docker-build` xanh (3 ảnh build không lỗi).

**Rủi ro / cần xác nhận trước khi `git push`.** Đây là lần đưa mã nguồn lên GitHub đầu tiên của repo — có tác động ra ngoài (remote công khai). Sẽ hỏi chủ dự án xác nhận trước khi chạy `git push` (commit đầu + nhánh CI), theo đúng quy định "chỉ commit, push hay merge khi chủ dự án yêu cầu".

## [0.3b] Workflow deploy tự động lên VPS dùng chung (157.10.200.117) - 2026-12-09

**Bối cảnh.** Nối tiếp [0.3]. Hiện triển khai hoàn toàn bằng tay theo `saas-infra/deploy/README.md` mục "VPS dùng chung (pilot, S92)": build 3 ảnh **ở máy local** (VPS RAM nhỏ, không build trên đó), `docker save | ssh | docker load` lên `~/saas-miniapp`, gắn tag `prev`/`latest`, `docker compose -f compose.yml -f compose.shared.yml up -d --no-build`. Caddy dùng chung `~/edge` (không thuộc dự án nào, có cả PNTicket) — tuyệt đối không động vào, chỉ sửa đúng file `~/edge/conf/sites/saas-miniapp.caddy` khi cần, và việc đó **vẫn để tay**, không đưa vào workflow này.

**Nguyên tắc (theo đúng ràng buộc "không tự triển khai production khi chưa được duyệt" + CLAUDE.md "chỉ push/merge khi được yêu cầu"):**
- Workflow **chỉ chạy bằng tay** (`workflow_dispatch`), **không** tự chạy khi push/merge vào `main`.
- Dùng GitHub Environment `production` có **required reviewer** (chủ dự án) — GitHub tự chặn job `deploy` lại chờ bấm Approve, đây là cổng xác nhận thật ở tầng hạ tầng, không chỉ là lời hứa trong mô tả.
- Job `deploy` chỉ sửa trong `~/saas-miniapp` (đổi tag ảnh + `docker compose up -d --no-build`), không đụng `~/edge`, không đụng site khác.
- Tự rollback (gắn lại tag `prev`, `up -d --no-build`) nếu health check sau triển khai thất bại (3 lần `curl /health/ready` cách 5s); không tự rollback khi migration đã chạy xa hơn bản cũ (giống README đã ghi: migrate đã chạy thì không lùi được bằng cách đổi tag ảnh — phải khôi phục từ backup, xem mục "Khôi phục thật").

**Việc làm.**
1. `.github/workflows/deploy.yml`:
   - Job `build`: `docker buildx build --platform linux/amd64` 3 ảnh (api/portal/runtime, tag theo short SHA), `docker save | gzip` thành 1 file, `upload-artifact` (giữ 1 ngày, không log ảnh ra ngoài).
   - Job `deploy` (`needs: build`, `environment: production` → chờ Approve): `download-artifact`, SSH vào VPS bằng key riêng cho CI (secrets `DEPLOY_SSH_HOST`, `DEPLOY_SSH_USER`, `DEPLOY_SSH_PORT`, `DEPLOY_SSH_KEY`), gắn tag `prev` cho ảnh `latest` cũ, `docker load` ảnh mới, gắn `latest`, `docker compose -f compose.yml -f compose.shared.yml up -d --no-build` trong `~/saas-miniapp`.
   - Job `deploy` tiếp: health check `curl https://$API_DOMAIN/health/ready` (biến repo `vars.API_DOMAIN`, không phải secret); thất bại thì tự đổi `prev` → `latest` và `up -d --no-build` lại, rồi báo lỗi để chủ dự án biết (không tự thử lại nhiều lần).
2. Cập nhật `saas-infra/deploy/README.md`: thêm mục "Triển khai qua GitHub Actions" (cách bấm Run workflow, cách Approve, rollback tay nếu auto-rollback cũng fail), giữ nguyên mục triển khai tay làm phương án dự phòng.
3. **Phần chủ dự án tự làm (không thể làm hộ vì cần quyền SSH/VPS thật):**
   - Tạo (hoặc xác nhận đã có) user SSH riêng cho CI trên VPS, giới hạn ở nhóm `docker` và thư mục `~/saas-miniapp` (không dùng `root` nếu tránh được).
   - Tạo cặp khóa SSH riêng cho GitHub Actions (`ssh-keygen -t ed25519 -f deploy_ci -N ""`), thêm public key vào `~/.ssh/authorized_keys` của user đó trên VPS.
   - Trong GitHub repo → Settings → Environments → tạo `production`, bật "Required reviewers" = chính chủ dự án.
   - Settings → Secrets and variables → Actions: thêm secret `DEPLOY_SSH_HOST` (`157.10.200.117`), `DEPLOY_SSH_USER`, `DEPLOY_SSH_KEY` (private key vừa tạo), tuỳ chọn `DEPLOY_SSH_PORT`; thêm **variable** (không phải secret) `API_DOMAIN` (tên miền API thật đang chạy, dùng để health check).
4. Mình không nhập, không nhìn thấy khóa riêng/mật khẩu VPS ở bước nào — chủ dự án tự dán vào GitHub Secrets.

**Kiểm tra.** Chạy thử `workflow_dispatch` một lần thật (sau khi đã cấu hình secrets), xác nhận: Approve xong mới chạy; `docker compose ps` trên VPS thấy ảnh mới; health check OK; thử giả lập fail (tag sai) để xem auto-rollback hoạt động.

**Rủi ro.** VPS dùng chung với PNTicket và site khác — mem_limit đã đặt trong `compose.shared.yml`, workflow không đổi giới hạn này. Nếu SSH key hoặc secret bị lộ thì có thể triển khai mã lạ lên VPS — nên dùng key riêng cho CI (không dùng key cá nhân), xoay được độc lập, và giữ Required reviewer.

## [S137] Chuông thông báo cạnh avatar trên topbar (theo builder.miniapp.vn) - 2026-12-09 (TẠM DỪNG, xem task.md S137)
- Thêm nút chuông bên trái avatar. Bấm mở popup: tiêu đề "Thông báo" + dòng phụ ("N thông báo mới" hoặc "Không có thông báo mới"), nút **Đọc tất cả**, **Xem tất cả** (sang `/alerts`), danh sách thông báo hoặc trạng thái rỗng "Chưa có thông báo / Sự kiện quan trọng sẽ xuất hiện tại đây.", chân popup báo khi trình duyệt chặn thông báo.
- Nguồn dữ liệu (chưa có API thông báo riêng): số đơn/lịch hẹn chờ xác nhận (đã có trong Shell), hóa đơn chờ xuất (quản trị nền tảng), nhắc gói sắp hết/đã hết hạn. Mỗi thông báo có `id` kèm số lượng; "Đọc tất cả" ghi các `id` vào `localStorage` (`portal.notices.read`), số tăng lên thì lại thành chưa đọc.
- Mã thuần có spec: `features/alerts/lib/notifications.ts`; giao diện: `features/alerts/components/NotificationBell.tsx`; gắn vào `Shell.tsx`.
- Kiểm: tsc, jest, browser (rỗng, có thông báo, đọc tất cả, Esc, bấm ngoài, 375px).

## [S138] API lịch sử cho chuông Portal - 2026-12-11

- Chuyển cách đọc lịch sử của Phong Nhung Ticket vào feature `alerts`, dùng đơn hàng và lịch hẹn online của shop trong 7 ngày gần nhất, tối đa 50 mục, kèm trạng thái hiện tại. Giữ mã mục ổn định khi trạng thái nghiệp vụ thay đổi.
- Dùng Manage API và `withMerchant`; chỉ trả mã, thời điểm, loại và trạng thái để chuông hiển thị. Kiểm thử xác thực, quyền STAFF, cách ly shop, giới hạn lịch sử và cập nhật hợp đồng API.
- Phạm vi là API đọc cho chuông. Trạng thái đã đọc theo tài khoản và phần giao diện thuộc công việc sau.

### [S137] Tiếp tục gắn chuông Portal - 2026-12-11

- Gắn chuông trước avatar. Lấy lịch sử đơn/lịch từ API S138 qua BFF của cửa hàng đang chọn. Giữ nhắc gói và hóa đơn từ số liệu hiện có.
- Lưu các ID đã đọc trong localStorage theo tài khoản và cửa hàng. Popup có trạng thái tải, lỗi, rỗng và danh sách, với Esc, bấm ngoài và liên kết tới trang nghiệp vụ.
- Dùng demo PostgreSQL local riêng. Kiểm tra tại 375, 768 và 1280 px, gồm nạp dữ liệu thật, đánh dấu đọc, tải lại và đổi cửa hàng. Chạy typecheck và test.

## [S140] Trạng thái đọc và số trên chuông - 2026-12-11

- Dùng bố cục lọc và nhóm trạng thái của Dashboard Phong Nhung Ticket làm tham chiếu. Khi bấm một tin, cập nhật ngay trạng thái và số chưa đọc, giữ localStorage theo người dùng và shop.
- Nạp lại lịch sử khi mở chuông. Kiểm chuỗi số sau khi đọc từng tin, đọc tất cả, có tin đến, tải lại và chuyển tab ở 375 px.

## [S141] Chiều rộng nút chọn cửa hàng - 2026-12-11

- Dùng `max-content` để nút ôm tên và mũi tên, giới hạn tên dài theo kích thước màn hình. Neo danh sách chọn vào topbar trên điện thoại và kiểm ở 1080 và 375 px.

## [S142] Form cài đặt lịch hẹn - 2026-12-11

- Gom trường vào nhóm giờ nhận lịch, quy tắc đặt lịch và nhân viên. Dùng checkbox có nhãn cho các ngày trong tuần, select giờ và phút theo hệ 24 giờ, cùng đơn vị hiển thị cho ô số.
- Kiểm tại 1115 px và 375 px, kiểm bàn phím, giá trị giờ/phút và lưu lại qua API hiện có. Mở demo thẳng vào cài đặt trên trang Lịch hẹn.

## [S143] Căn hàng ô nhập Quy tắc đặt lịch - 2026-12-11

- Căn đáy ô nhập trong cùng hàng và làm ô số có đơn vị cao bằng ô chọn. Kiểm khi nhãn dài xuống dòng ở 350 px, ở 375 px và desktop.


## [S144] Audit Lịch hẹn, form, responsive và accessibility - 2026-12-11
- Phạm vi: trang local `/bookings`, tab Cài đặt đặt lịch và khung Portal dùng chung; giữ bố cục desktop sidebar/topbar/nội dung. Ngoại lệ theo yêu cầu: bên trong form chuyển một cột.
- Trước code: đã chụp 1440/768/390; 5 lỗi: gradient/bóng cạnh tranh nội dung; nhiều điểm xanh cùng cấp; form nhiều cột; chữ nhỏ/nhóm sát; tab 35px và tương phản xanh chưa đủ.
- Quy chuẩn: spacing 4/8/12/16/24/32, typography 14/16/20/24, màu gốc #FFFFFF/#F4F6F8/#172B4D/#175CD3/#B42318; màu phụ pha từ gốc, không gradient.
- Kiểm blur và submit bằng schema hiện có; lỗi hướng dẫn sửa, liên kết aria, focus lỗi đầu tiên; không validate lúc gõ. Giữ thứ tự trường và endpoint/payload. Thêm test logic trước implementation.
- Danh sách lịch vốn là card, không có table cần chuyển ở trang này. Kiểm reflow 320/350/390/768/1024/1440, 44px, bàn phím, reduced motion, trạng thái lỗi/loading/disabled và chụp ảnh 390/768/1440.
- Chạy typecheck và test 5 gói trên DB test local; tài liệu kết quả có bảng trước/sau, giới hạn audit (không tuyên bố chứng nhận toàn Portal).


## [S145] Bỏ ký tự thừa trong tooltip menu - 2026-12-11
- Bỏ hậu tố `  [` trong hai nhãn `data-label` của nút mở rộng/thu gọn; giữ hành vi phím tắt và aria-label. Kiểm Portal typecheck/test và tooltip local.


## [S146] Thống nhất thông báo kết quả thao tác - 2026-12-11
- Rà Portal: success đa số `.alert--ok role=status`, riêng Payments/Alerts là `.alert` trung tính, cài lịch dùng live region chữ trần. ErrorBox đã role alert; hướng dẫn/quyền/khóa webhook là thông tin lâu dài, không phải success toast.
- Thêm StatusNotice dùng chung cho thông báo kết quả, icon xác nhận, live region và nút đóng khi caller cung cấp. Không tự mất theo timer; success form xóa khi sửa tiếp hoặc bắt đầu request mới. Payments đặt kết quả sau actions, ngoài form có key để live region không bị remount mỗi lần lưu; loading đổi chữ.
- Chuẩn hóa CSS success hiện có theo token màu phẳng; áp dụng component Payments, email và cài lịch. Giữ lỗi tại form/ô, không chuyển lỗi hoặc secret thành toast. Không sửa dữ liệu thanh toán thật khi kiểm: browser test response giả lập local, không forward PUT/rotate.
- Portal typecheck/test và kiểm hành vi component bằng browser test (Jest hiện không cấu hình TSX component), kiểm local 390/desktop: success/dismiss/edit/reset/error, responsive. Ghi quy tắc và bảng audit vào tài liệu UI.

- Sau khi rà: chuyển thêm 11 block success hiện có ở các feature sang cùng StatusNotice (giữ nguyên nội dung và state), không nhân bản cách trình bày.


## [S147] Form Thêm lịch cho khách - 2026-12-11
- Phạm vi AddBooking, logic validation thuần và CSS BEM riêng; giữ API, clientRef chống trùng, thứ tự trường. Dùng skill evon:ui-ux cho component nhỏ (anthropic-skills không có ui-ux); token hiện có, không thêm thư viện. Yêu cầu xử lý form/API của người dùng ưu tiên giới hạn mockup của skill.
- Hai nhóm fieldset: Lịch hẹn và Thông tin khách; ngày/giờ và tên/điện thoại hai cột ≥640px, một cột khi hẹp. Label htmlFor/id, textarea ghi chú. * bắt buộc; tùy chọn ghi Không bắt buộc (đã thông báo cách hiểu).
- Validate schema khi blur/submit; giữ lỗi cho tới lần blur tiếp; focus ô sai đầu tiên; giữ dữ liệu nếu POST lỗi; loading/latch chống submit lặp. Dùng helper thuần và test trước implementation.
- Kiểm browser mock POST không tạo lịch thật: required, phone, retry giữ clientRef, loading/double click, giữ nội dung, Tab/focus, screenshot 390/768/1440 và axe. Cập nhật UI/design rules và nhật ký.


## [S148] Bộ lọc Lịch hẹn mobile - 2026-12-11
- Lưới 2×2 dưới 480px cho riêng bộ lọc trạng thái, giữ desktop và tab Danh sách/Cài đặt. Preview 390px.

## [S149–S150] Rà soát API và Portal
- S149: tái hiện việc gửi trùng sau khi giảm số phút nhắc, phân biệt thư gửi thành công với thư bị bỏ và giữ hành vi nhắc sau đổi giờ.
- S150: tái hiện đổi bộ lọc trong lúc PUT trạng thái đang chờ, sau đó tải lại bằng bộ lọc hiện hành.
- Chạy toàn bộ typecheck, test và build sau từng bản sửa trước khi chuyển tiếp.

## [S151–S152] Rà soát lượt hai: thư nhắc và bản nháp SMTP
- S151: tạm giữ thư đầu trong lô, đổi giờ lịch của thư thứ hai, kiểm tra thư cũ bị bỏ và thư mới gửi đúng mốc. Xác minh trạng thái lần nhận trước khi soạn thư.
- S152: giả lập Gmail đã lưu và gửi thử, xác nhận dịch vụ tùy chỉnh, máy chủ và cổng được giữ khi làm mới kết quả gửi.
- Chạy gate toàn workspace sau từng mục trước khi chuyển sang sửa mục tiếp theo.

## [S153–S154] Tác vụ email và form SMTP
- S153: mô phỏng lỗi độc lập của tác vụ báo shop, giữ hai tác vụ nhắc còn lại trong cùng lượt.
- S154: khớp preset theo hostname và cổng, kiểm payload lưu lại cấu hình tùy chỉnh. Chia form theo nhóm cấu hình gửi, sự kiện và xác nhận; dùng label rõ ràng và vùng nhấn 44px. Kiểm 390px và 979px, dựng phản hồi API giả khi thử form.
- Chỉ đóng từng mục sau typecheck, toàn bộ test và build.

## [S159] Nút thao tác nhanh trong mẫu cửa hàng - 2026-12-12
- Chỉ sửa `saas-api/src/templates/catalog.ts`. Mỗi nút khai đích bắt buộc (`SystemPage` hoặc `chat_oa`), bỏ cách rơi về trang danh sách khi thiếu `page`.
- Nhãn nào không có đúng trang hay liên kết thì đổi nhãn (Flash sale, Combo, Hàng mới, nhóm dịch vụ spa); tư vấn/hỗ trợ dùng `chat_oa`. Không thêm tính năng, không sửa dữ liệu cửa hàng đã tạo.
- Test viết trước: `saas-api/src/templates/catalog.spec.ts` chốt nhãn và đích của từng nút trong 4 mẫu.

## [S160] Tab Lịch hẹn của shop dịch vụ
- Runtime không biết mã mẫu, nên suy loại shop từ dữ liệu đã có: nội dung có dịch vụ và không có sản phẩm thì là shop dịch vụ; có sản phẩm thì giữ cách hiện của shop bán hàng (kể cả shop bán cả hai). Chưa có nội dung hoặc chưa có món nào thì xét thanh điều hướng: có trang Dịch vụ, không có Sản phẩm/Giỏ hàng.
- Gom logic thuần vào `saas-apps/src/shop-kind.ts` (loại shop, chữ của trang đơn/lịch), viết test trước.
- Shop dịch vụ: tiêu đề “Lịch hẹn”, câu trống/đang tải/lỗi nói về lịch hẹn, nút “Xem dịch vụ” mở trang Dịch vụ; có lịch thì không thêm dòng “chưa có đơn” bên dưới. Shop bán hàng giữ nguyên.
- Kiểm: typecheck, test, xem trên Runtime local ở cả hai loại shop. Không đụng API/DB.
