# 10 — Kế hoạch gốc: giai đoạn 0–9 (lập 03/12/2026)

> **Đọc file này khi:** cần biết một bước đánh số (ví dụ 3.4, 7.3, 9.2) trong `task.md` nghĩa là gì, hoặc muốn xem lý do của thứ tự xây dựng ban đầu.
> **Nguồn sự thật cho:** danh sách bước 0.1–9.4 và tiêu chí "Xong khi" gốc của từng bước, mốc M0–M5, ước lượng chi phí ban đầu.
> **Không chứa:** việc đang làm (xem [`08-pilot.md`](08-pilot.md)), việc sau thử nghiệm (xem [`09-sau-pilot.md`](09-sau-pilot.md)), trạng thái từng bước (xem [`../task.md`](../task.md)).

**Đây là tài liệu lịch sử.** Từ 06/12/2026 thứ tự làm việc theo [`08-pilot.md`](08-pilot.md); stack và cấu trúc thư mục ở đây là bản đề xuất 03/12, bản thật ở [`04-architecture.md`](04-architecture.md) và ADR-002 trong [`decisions.md`](decisions.md). Giữ nguyên để các mã bước trong `task.md` vẫn tra được.

Dự án riêng, tách khỏi PhongNhungTicket. Cơ sở: [`01-product.md`](01-product.md) (Phụ lục A là kết quả xem builder.miniapp.vn), [`04-architecture.md`](04-architecture.md). Thứ tự chủ dự án chọn: **dựng nền tảng trước → tạo app demo giống trang mẫu → mở rộng nghiệp vụ**.

---

## Nguyên tắc
1. **Một runtime chung, cấu hình riêng theo merchant.** Mặc định là một Zalo Mini App chung (`zalo.me/s/<appId>/?merchantId=…`). App Zalo riêng là gói bán thêm về sau.
2. **Cấu hình là dữ liệu.** Giao diện là App Config (JSON, kiểm bằng Zod) gồm bản nháp và bản phát hành. Đổi giao diện không cần build lại app.
3. **Một bộ component khối dùng chung** cho runtime (Zalo) và preview (Portal), để bản xem trước khớp 1:1 với app thật.
4. **Hai nhóm API:** `manage/*` (chủ shop, cần đăng nhập) và `public/*` (Mini App, theo `merchantId`).
5. **Mỗi bước nhỏ, có tiêu chí "xong" kiểm chứng được.** Không sang bước sau khi bước trước chưa đạt.

## Stack đề xuất

| Lớp | Chọn | Lý do |
|---|---|---|
| Monorepo | pnpm workspaces + Turborepo | Đã quen pnpm; cache build |
| API | NestJS + PostgreSQL (Kysely hoặc Drizzle) + Redis | Đã quen NestJS/pg; query builder có type |
| Portal (Builder + CMS) | Next.js (App Router) + Tailwind + dnd-kit + react-hook-form | Giống stack đối thủ và dashboard hiện có |
| Runtime | React + zmp-ui + zmp-sdk (Vite) | Chuẩn Zalo Mini App |
| Dùng chung | `packages/schema` (Zod), `packages/blocks` (React), `packages/ui` (token) | Một nguồn định nghĩa cho cả 3 app |
| Lưu ảnh | MinIO (local); dev/staging có thể dùng R2 với **dữ liệu giả**; production **lưu trữ tại Việt Nam** | Zalo yêu cầu xử lý/lưu dữ liệu tại VN (ADR-001 D4) |
| Hạ tầng | Docker Compose hoặc Postgres Homebrew (dev); Railway chỉ cho staging dữ liệu giả; **production tại VN** (Viettel IDC/VNPT/FPT/BizFly) | ADR-001 D4 |
| CI | GitHub Actions: lint, typecheck, test, build | Tái dùng kinh nghiệm CI hiện có |

### Cấu trúc repo dự kiến (03/12; cấu trúc thật xem `PROJECT_STRUCTURE.md` và ADR-002)
```
saas-miniapp/
├─ apps/
│  ├─ api/          NestJS: modules auth, merchants, apps, config, catalog, media, entitlements, public
│  ├─ portal/       Next.js: /login, /apps, /builder/[appId], /cms/*, /billing
│  └─ runtime/      Zalo Mini App: đọc merchantId → miniapp-launch → render
├─ packages/
│  ├─ schema/       Zod: AppConfig, Theme, Navigation, Page, Block<type,variant,props>, DTO API
│  ├─ blocks/       Component khối + "editor meta" (tên, nhóm, thumbnail, form thuộc tính)
│  ├─ ui/           Design tokens, theme → CSS variables
│  └─ api-client/   Client có type cho Manage API và Public API
├─ infra/           docker-compose (postgres, redis, minio), seed
└─ docs/adr/        Ghi các quyết định kiến trúc
```

---

## Giai đoạn 0: Chuẩn bị (tuần 1–2)

| # | Bước | Ai | Xong khi |
|---|---|---|---|
| 0.1 | Đọc 3 tài liệu Zalo: Developer Program Agreement, ngành hàng hạn chế, quy trình xác minh (link trong mục 1.1 của bản phân tích). Ghi kết luận: **một app chung có được phục vụ nhiều merchant không**, cần giấy tờ gì | Chủ dự án + Claude | Có ADR-001 "Mô hình xuất bản" |
| 0.2 | Tạo Zalo OA + Zalo Mini App cho nền tảng (tài khoản doanh nghiệp của chủ dự án), lấy App ID và quyền truy cập bản Development/Testing | Chủ dự án | Có App ID, chạy được "hello world" bằng `zmp start` và quét QR |
| 0.3 | Tạo repo, dựng khung monorepo như trên, ESLint/Prettier/TS strict, CI chạy lint + typecheck + test | Chủ dự án tạo repo; Claude dựng khung | CI xanh trên nhánh `main` |
| 0.4 | `infra/docker-compose.yml`: Postgres, Redis, MinIO; script `pnpm dev` chạy cả 3 app | Claude | Một lệnh chạy được toàn bộ ở local |
| 0.5 | ADR-002 Đa tenant (RLS theo `merchant_id`), ADR-003 Định dạng App Config + cách quản lý phiên bản | Claude, chủ dự án duyệt | ADR được duyệt |
| 0.6 | (Song song) Nghiên cứu người dùng: tuyển 8–10 chủ shop để phỏng vấn (mục 7 của bản phân tích) | Chủ dự án | Có lịch phỏng vấn |

## Giai đoạn 1: Nền móng backend (tuần 3–5)

| # | Bước | Xong khi |
|---|---|---|
| 1.1 | Module **auth**: đăng ký/đăng nhập chủ shop bằng email + mật khẩu (argon2), JWT access + refresh xoay vòng, quên mật khẩu (email qua HTTP API) | Test e2e đăng ký → đăng nhập → làm mới token |
| 1.2 | **merchants** + **merchant_users** (OWNER/ADMIN/STAFF), **apps** (`kind`: miniapp/website, `status`). Khóa chính UUIDv7 | Tạo merchant thì tự tạo 1 app miniapp |
| 1.3 | **Row-Level Security**: mọi bảng nghiệp vụ có `merchant_id`; interceptor đặt `app.merchant_id` theo request; role DB của app không có BYPASSRLS | **Test chéo tenant**: user merchant A không đọc/sửa được dữ liệu B (chạy trong CI) |
| 1.4 | **entitlements**: `plans`, `entitlements(merchant_id, key, quota, expires_at)`, `usage_counters`; guard `@RequireEntitlement('branches')` | API `GET /manage/entitlements/summary` trả quota/đã dùng |
| 1.5 | **media**: upload qua presigned URL (R2/MinIO), giới hạn loại và dung lượng, trừ quota lưu trữ | Upload ảnh từ Portal, hiển thị qua CDN URL |
| 1.6 | **audit log** + correlation ID + `/health/live`, `/health/ready`; chuẩn lỗi `{code, message}` | Log có `merchantId`, `requestId` |

## Giai đoạn 2: App Config và hệ thống khối (tuần 5–7)

| # | Bước | Xong khi |
|---|---|---|
| 2.1 | `packages/schema`: `AppConfig = { version, theme, navigation, pages: { home: { background, blocks[] } }, systemPages: {...}, features: {miniChat, miniGame} }`; `Block = { id, type, variant, props, data? }` | Zod parse được config mẫu; sinh ra type TS |
| 2.2 | **Block registry** trong `packages/blocks`: mỗi khối gồm `{ type, group, variants[], propsSchema, defaultProps, Component, dataSource? }` | Thêm khối mới không phải sửa mã lõi |
| 2.3 | **10 khối đầu** (mỗi khối 1–2 biến thể): Header, Banner, Thao tác nhanh, Danh mục, Lưới sản phẩm, Lưới dịch vụ, Ưu đãi, CTA/Quan tâm OA, Tin tức, Lợi ích & cam kết | Storybook hoặc trang demo hiển thị đủ 10 khối |
| 2.4 | API nháp/phát hành: `GET/PUT /manage/apps/:id/draft` (khóa lạc quan bằng `revision`), `POST /manage/apps/:id/releases` (chụp lại bản nháp, bất biến), `POST …/releases/:rid/rollback` | Lưu đồng thời 2 tab → tab sau nhận 409 |
| 2.5 | `GET /public/miniapp-launch?merchantId=` trả `{ merchant, theme, navigation, home, features }` của **bản phát hành**, cache Redis, xóa cache khi phát hành | Thời gian phản hồi p95 < 100ms khi trúng cache |
| 2.6 | Public data API cho khối: `/public/banners`, `/public/categories`, `/public/products`, `/public/services`, `/public/promotions`, `/public/posts`, có `merchantId` + phân trang + `sortBy` | Khối nhận dữ liệu thật thay cho dữ liệu giả |

## Giai đoạn 3: Runtime Zalo Mini App (tuần 7–9)

| # | Bước | Xong khi |
|---|---|---|
| 3.1 | Khởi động: đọc `merchantId` từ query/deeplink → lưu trong phiên → gọi `miniapp-launch` → áp theme (CSS variables) → render thanh điều hướng | Mở `zalo.me/s/<appId>/?merchantId=A` và `=B` ra 2 giao diện khác nhau |
| 3.2 | Trang chủ render khối từ config; khối lạ hoặc lỗi thì **bỏ qua**, không làm sập app (error boundary cho từng khối) | Config có khối không tồn tại vẫn chạy |
| 3.3 | Trang hệ thống v1: Danh sách sản phẩm/dịch vụ, Chi tiết, Tin tức, Cá nhân | Đi hết các trang không lỗi |
| 3.4 | Đăng nhập Zalo: `getUserInfo`, xin SĐT (token → server đổi số), tạo `customers(merchant_id, zalo_user_id)`; phiên khách do server cấp, **không tin `merchantId` từ client cho dữ liệu riêng tư** | Khách ở merchant A không thấy dữ liệu của mình ở merchant B |
| 3.5 | Deploy bản Testing lên app chung, script `deploy` trong CI (chạy tay) | Quét QR Testing trên điện thoại thật |

## Giai đoạn 4: Builder trong Portal (tuần 8–11)

| # | Bước | Xong khi |
|---|---|---|
| 4.1 | Khung editor 3 cột: **Cấu trúc trang** (danh sách khối, kéo sắp xếp, xóa, ẩn) – **Khung điện thoại** (render bằng `packages/blocks`, bấm khối để chọn) – **Thuộc tính** | Chọn khối ở cột trái hoặc ở preview đều đồng bộ |
| 4.2 | Hộp **"+ Thêm khối"**: nhóm, tìm kiếm, ảnh biến thể; thêm vào vị trí đang chọn | Thêm đủ 10 khối |
| 4.3 | Form thuộc tính **tự sinh từ `propsSchema`** (màu, chữ, ảnh, bật/tắt, danh sách mục có sắp xếp/ẩn); chọn nguồn dữ liệu (danh mục X, 8 sản phẩm mới nhất…) | Không phải viết form tay cho từng khối |
| 4.4 | Bảng **Thanh điều hướng** + **Cấu hình chung** (màu thương hiệu, logo, tên, MiniChat/MiniGame) + nền trang | Đổi màu thương hiệu thì toàn app đổi theo |
| 4.5 | Lưu nháp (tự lưu sau 2 giây + nút Lưu), Undo/Redo, cảnh báo khi rời trang chưa lưu, xử lý 409 | Mất mạng giữa chừng không mất thay đổi đã lưu |
| 4.6 | **Xuất bản** + lịch sử phiên bản + rollback; **QR preview** (link Testing kèm `merchantId` + `preview=draft` có token ngắn hạn) | Quét QR thấy bản nháp; bấm Xuất bản thì người dùng thật thấy bản mới |
| 4.7 | Chặn màn hình nhỏ, phím tắt cơ bản, khả năng truy cập (aria) | Kiểm tra bằng Playwright |

## Giai đoạn 5: CMS tối thiểu (tuần 10–12)

| # | Bước | Xong khi |
|---|---|---|
| 5.1 | Thông tin cửa hàng, chi nhánh (trừ quota `branches`), liên kết Zalo OA | Khối Header/CTA lấy dữ liệu thật |
| 5.2 | Banner, Danh mục, Sản phẩm (biến thể, giá, giá gốc, ảnh), Dịch vụ (thời lượng, số buổi) | CRUD + sắp xếp + ẩn/hiện |
| 5.3 | Ưu đãi/Voucher (chỉ hiển thị, chưa áp vào đơn), Tin tức | Khối Ưu đãi, Tin tức hiện dữ liệu thật |
| 5.4 | Nhập/xuất CSV sản phẩm | Nhập 500 sản phẩm không lỗi |

## Giai đoạn 6: Template và app demo (tuần 12–13) ← mốc "demo giống trang mẫu"

| # | Bước | Xong khi |
|---|---|---|
| 6.1 | **Template** = App Config + dữ liệu mẫu (banner, danh mục, sản phẩm, ảnh). "Dùng mẫu" thì sao chép vào merchant (giữ `template_id` để thống kê) | Tạo shop mới từ mẫu trong < 30 giây |
| 6.2 | Trang **Kho mẫu** công khai (lọc theo ngành, xem trước, QR quét bằng Zalo) | Truy cập không cần đăng nhập |
| 6.3 | **2 app demo**: (a) Spa (tương tự "Luna Spa"), (b) Cửa hàng/F&B. Tùy chọn thứ 3: Nhà xe (nghiệp vụ tham khảo từ PNTicket) | Quét QR thấy app demo chạy trên Zalo |
| 6.4 | Luồng đăng ký → chọn mẫu → sửa trong Builder → Xuất bản, chạy hết trong 10 phút | 3 người ngoài tự làm được (usability test) |

## Giai đoạn 7: Đơn hàng và thanh toán (tuần 13–16)

| # | Bước | Xong khi |
|---|---|---|
| 7.1 | Giỏ hàng, đặt hàng (idempotency key), trạng thái đơn, trang "Quản lý đơn hàng" cho khách | Đặt đơn COD từ đầu đến cuối |
| 7.2 | **Chuyển khoản VietQR tự đối soát** (SePay/Casso webhook, tài khoản ngân hàng **của từng merchant**, tiền không qua nền tảng) | Tiền về thì đơn tự chuyển "Đã thanh toán" |
| 7.3 | Thông báo đơn mới cho chủ shop (Portal + email/Zalo); màn hình xử lý đơn trên mobile | Nhân viên nhận và xử lý đơn trên điện thoại |
| 7.4 | Đặt lịch dịch vụ (cho Spa): khung giờ, nhân viên, nhắc lịch | Khách đặt lịch, shop xác nhận |

## Giai đoạn 8: Gói, Credit và bán hàng (tuần 16–18)

| # | Bước | Xong khi |
|---|---|---|
| 8.1 | Ví Credit (sổ cái bất biến), nạp bằng chuyển khoản (đối soát tự động) | Nạp tiền thì số dư tăng đúng |
| 8.2 | Kho tiện ích: mua gói dung lượng, chi nhánh, add-on → cấp entitlement có hạn | Mua +1 chi nhánh thì tạo được chi nhánh thứ 2 |
| 8.3 | Trang Tài nguyên sử dụng, nhắc gia hạn, khóa mềm khi hết hạn | Hết hạn thì app vẫn mở được nhưng Builder bị khóa |

## Giai đoạn 9: Beta và ra mắt (tuần 18–20)

| # | Bước | Xong khi |
|---|---|---|
| 9.1 | Rà soát bảo mật (OWASP, RLS, upload, rate limit `public/*`), test tải `miniapp-launch` | Không còn lỗi mức Cao |
| 9.2 | Giám sát: log tập trung, cảnh báo lỗi 5xx, backup DB hằng ngày + diễn tập khôi phục | Khôi phục thử thành công |
| 9.3 | Điều khoản dịch vụ, chính sách dữ liệu cá nhân (Nghị định 13), quy trình xác minh merchant theo yêu cầu Zalo | Có văn bản pháp lý |
| 9.3b | Tuân thủ ADR-001 D5: màn hình đồng ý trước khi lấy SĐT/Follow OA, trang thông tin nhà phát triển + merchant, kênh khiếu nại theo merchant (3/7 ngày làm việc), xóa dữ liệu merchant trong 24h, kiểm duyệt ngành có điều kiện, nhật ký ≥ 12 tháng | Có test cho từng mục |
| 9.3c | Chuyển hạ tầng production sang nhà cung cấp tại VN; hỏi Zalo 4 câu hỏi mở của ADR-001 | Zalo trả lời bằng văn bản |
| 9.4 | Nộp Zalo duyệt bản Production của app chung; pilot 3–5 shop thật | 3 shop có đơn thật |

---

## Sau ra mắt (thứ tự ưu tiên tạm thời, chốt lại sau nghiên cứu người dùng)
Loyalty (điểm/hạng/đổi quà) → ZNS automation → ZaloPay → MiniGame → Affiliate → App Zalo riêng → Website + tên miền riêng → MoMo/TikTok Minis.

## Mốc tổng quan

| Mốc | Tuần | Kết quả demo được |
|---|---|---|
| M0 | 2 | Repo + CI + hello-world trên Zalo |
| M1 | 7 | API + App Config; dùng curl đổi config thì app đổi giao diện |
| M2 | 11 | Builder kéo thả, xuất bản, QR preview |
| **M3** | **13** | **2 app demo từ template, giống trang mẫu** |
| M4 | 16 | Đặt hàng + thanh toán tự đối soát |
| M5 | 20 | Beta với shop thật |

Ước lượng cho 1 dev chính + AI hỗ trợ. Sai số ±30%, cần xem lại sau M1.

## Cách làm việc cùng Claude cho từng bước
1. Mở bước trong [task.md](../task.md), đánh dấu `[~]`.
2. Nhánh `hieufeature_<tên-bước>` → PR nhỏ (mỗi PR 1 bước hoặc ít hơn).
3. Mỗi PR có test tương ứng với tiêu chí "Xong khi"; thay đổi UI có ảnh chụp Playwright.
4. Ghi phát hiện mới vào mục **Phát hiện mới** của `task.md` này.

---

## Phụ lục A. Kế hoạch giai đoạn theo bản phân tích 03/12

> Chuyển nguyên văn từ bản phân tích (mục 5). Lộ trình đang theo là bảng Mốc trong [README.md](README.md) và `task.md`.

Giả định đội 1 dev full-stack chính (anh) + AI hỗ trợ, cộng 1 designer bán thời gian. Mốc thời gian là **ước lượng**, cần điều chỉnh sau giai đoạn 0.

#### Giai đoạn 0: Xác minh và nghiên cứu (2–3 tuần)
- [ ] Xác minh với Zalo: mô hình App ID (mục 3.4), thêm thành viên/dev, deploy bằng CLI không tương tác, chính sách nội dung động, quyền lấy SĐT, ZaloPay cho từng merchant, điều kiện trở thành đối tác. *Đây là cổng go/no-go.*
- [ ] Chạy nghiên cứu người dùng (mục 7): 8 phỏng vấn + khảo sát giá.
- [ ] Dùng thử miniapp.vn và 1–2 đối thủ khác (7 ngày miễn phí), ghi lại luồng onboarding và xuất bản thực tế.
- **Đầu ra:** quyết định ngành wedge, mô hình App ID, khung giá.

#### Thứ tự chủ dự án chọn (03/12): dựng nền tảng trước, rồi tạo app demo giống trang mẫu
Cách triển khai theo mô hình đối thủ:
1. **Nền móng:** `merchants` (tenant), `apps` (kênh: miniapp/website), `app_drafts` + `app_releases`, `entitlements`, Manage API + Public API (`/public/miniapp-launch?merchantId=` trả theme, thanh điều hướng, trang, khối).
2. **Runtime Mini App chung** (một Zalo App ID của nền tảng): đọc `merchantId`, gọi `miniapp-launch`, render Trang chủ theo khối; các trang nghiệp vụ là màn hình cố định.
3. **Builder trong Portal:** 3 cột (cấu trúc trang / preview điện thoại / thuộc tính), thư viện khối theo nhóm và biến thể, Lưu nháp, Xuất bản, QR preview.
4. **CMS tối thiểu** cung cấp dữ liệu cho khối: banner, danh mục, sản phẩm/dịch vụ, ưu đãi, tin tức.
5. **App demo:** 1–2 template (ví dụ Spa như "Luna Spa", hoặc nhà xe) chạy trên app chung, có QR để quét bằng Zalo.

#### Giai đoạn 1: MVP (8–10 tuần)
- Tenant, đăng ký/đăng nhập chủ shop, RBAC, 2FA.
- Builder v1: 10–12 block (Header, Banner, Danh mục, Lưới sản phẩm, Chi tiết sản phẩm, Văn bản, Ảnh, Nút, Form, Thông tin cửa hàng, Tab bar), theme, 5 template cho 1 ngành.
- Runtime render theo schema; preview iframe; publish/rollback phiên bản.
- Catalog + giỏ hàng + đơn hàng; **thanh toán chuyển khoản tự đối soát** + COD.
- Khách hàng (Zalo user + SĐT có đồng ý), thông báo đơn qua OA/ZNS (1–2 template).
- Wizard kết nối Zalo App ID + pipeline deploy.
- Billing thủ công (chuyển khoản, admin bật gói).
- **Tiêu chí xong:** 3 shop thật (pilot) chạy Mini App đã được Zalo duyệt và nhận ≥ 1 đơn thanh toán thật mỗi shop.

#### Giai đoạn 2: Product-market fit (8 tuần)
- Loyalty (điểm, hạng, voucher), Booking/đặt lịch (tận dụng lõi đặt chỗ của PNTicket).
- Báo cáo doanh thu/đơn/khách; Merchant view trên mobile cho nhân viên.
- ZaloPay; thêm 15 template; dùng thử tự phục vụ; billing tự động + hóa đơn.
- Đo lường: kích hoạt (publish trong 7 ngày), giữ chân tháng 2, GMV mỗi shop.

#### Giai đoạn 3: Mở rộng (liên tục)
- Add-on: MiniGame, Affiliate/CTV, Flash Sale, bảo hành điện tử.
- Open API + webhook + connector (Sheets, KiotViet/Sapo, GHN/GHTK).
- Marketing automation ZNS, AI chatbot (Claude API, dùng catalog + FAQ của shop làm ngữ cảnh).
- Enterprise: DB riêng, SLA, SSO.

#### Chi phí vận hành tháng ước lượng (giai đoạn 1–2)
Hosting (Railway Pro hoặc VPS) + Postgres + Redis + object storage + domain ≈ 1–3 triệu đồng. Phí ZNS tính theo tin và chuyển cho khách. **[Cần xác minh]** đơn giá ZNS hiện hành.

## Phụ lục B. Skill đã dùng khi phân tích

| Bước | Skill | Lý do |
|---|---|---|
| Khung nghiên cứu người dùng (mục 7) | `design:user-research` | Người dùng chỉ định. Cung cấp kế hoạch nghiên cứu, kịch bản phỏng vấn và khung tổng hợp. |
| Phân tích kiến trúc (mục 3–4) | dựa trên khung của `engineering:system-design` | Thiết kế ranh giới service, mô hình dữ liệu và luồng xuất bản. |
| Lập kế hoạch giai đoạn (mục 5) | dựa trên khung của `product-management:write-spec` / `sprint-planning` | Chia MVP và các giai đoạn tiếp theo. |
| **Bước sau** (chưa chạy) | `product-management:competitive-brief` | Mở rộng sang các đối thủ khác (ví dụ các nền tảng Zalo Mini App khác, Haravan, Sapo). |
| **Bước sau** | `design:research-synthesis` | Tổng hợp sau khi phỏng vấn xong. |
| **Bước sau** | `evon:ui-ux` hoặc `figma:figma-generate-design` | Dựng wireframe cho Builder và CMS. |
| **Bước sau** | `fullstack-dev-skills:nestjs-expert`, `postgres-pro`, `nextjs-developer` | Triển khai, khớp với stack đang dùng. |
