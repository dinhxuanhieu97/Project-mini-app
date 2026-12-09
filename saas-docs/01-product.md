# 01 — Sản phẩm: SaaS Zalo Mini App

> **Đọc file này khi:** cần hiểu vì sao làm sản phẩm này, cho ai, ranh giới không làm, rủi ro; trước khi đề xuất tính năng mới.
> **Nguồn sự thật cho:** chân dung sản phẩm, người dùng, phạm vi, danh sách "không làm", rủi ro sản phẩm, nghiên cứu đối thủ và người dùng.
> **Không chứa:** luật nghiệp vụ chi tiết (xem [`02-rules.md`](02-rules.md)), bảng và cột (xem [`03-data-model.md`](03-data-model.md)), kiến trúc (xem [`04-architecture.md`](04-architecture.md)), việc của từng mốc (xem [`08-pilot.md`](08-pilot.md)).

---

## 1. Chân dung tổng quan (30 giây)

| Tiêu chí | Nội dung |
|---|---|
| **Sản phẩm là gì?** | Nền tảng no-code để doanh nghiệp nhỏ có **Zalo Mini App bán hàng và đặt lịch** mà không cần lập trình. Chủ shop làm mọi việc trên **Portal** (web); khách của shop dùng Mini App trong Zalo. |
| **Dành cho ai?** | Shop nhỏ 1–50 nhân viên đang bán hoặc nhận lịch qua Zalo: spa, thời trang, F&B, siêu thị mini (4 mẫu có sẵn). |
| **Giải quyết bài toán gì?** | Chốt đơn và nhận lịch qua tin nhắn tốn thời gian; đối soát chuyển khoản bằng tay dễ sót; làm Mini App riêng thì đắt và phải qua thẩm định của Zalo. |
| **Khác biệt?** | (1) **Chuyển khoản tự đối soát**: tiền vào thẳng tài khoản của shop, SePay báo về, đơn tự chuyển sang "đã trả" (BR-013). (2) **Đặt lịch thật**, có giờ trống, sức chứa, nhân viên, thư nhắc (BR-020…027). (3) **Có gói miễn phí**, mua thêm bằng Credit theo từng tiện ích 12 tháng, không bắt trả trước cả năm (BR-060…063). |
| **Ranh giới:** | Không giữ tiền của khách, không làm sàn thương mại điện tử, không bán ngành cấm hoặc hạn chế theo danh mục của Zalo ([ADR-001](decisions.md) D3, D5). |
| **Trạng thái (08/12/2026):** | Lõi đã chạy trên local. Đang ở lộ trình thử nghiệm T1–T6, mục tiêu lên **bản Testing của Zalo** với vài shop dùng dữ liệu thử ([`08-pilot.md`](08-pilot.md)). Mốc T4 chờ Zalo App ID (Q08). |

---

## 2. Người dùng và phân quyền

### 2.1 Bốn nhóm người dùng

| Nhóm | Dùng gì | Đăng nhập bằng | Ghi chú |
|---|---|---|---|
| **Chủ shop và nhân viên** | Portal | Email + mật khẩu (BR-002) | Một tài khoản thuộc được nhiều shop, tối đa 10 shop do mình làm OWNER (BR-008) |
| **Khách của shop** | Mini App trong Zalo | Chưa đăng nhập; đặt đơn, đặt lịch bằng tên và số điện thoại | Đăng nhập bằng Zalo làm ở mốc T4. Khách của shop này không thấy dữ liệu của shop khác (BR-050) |
| **Quản trị nền tảng** | Trang `/platform` trong Portal | Tài khoản Portal được cấp quyền bằng lệnh DB | Duyệt tiền nạp không khớp, xuất hóa đơn Credit (BR-066). Không phải vai trò trong shop |
| **Bên vận hành** | Máy chủ, DB, sao lưu | — | Chủ dự án. Không dùng DB production để kiểm thử |

### 2.2 Vai trò trong shop (BR-001)

| Vai trò | Được làm |
|---|---|
| **OWNER** | Mọi việc. Riêng OWNER: cài tài khoản nhận tiền và khóa webhook (BR-005), cài thư báo |
| **ADMIN** | Mọi việc vận hành: giao diện, nội dung, đơn, lịch, tiện ích, ví, hóa đơn. Không cài tài khoản nhận tiền |
| **STAFF** | Xem nội dung; xử lý đơn và lịch hẹn |

Chi tiết từng route và vai trò được gọi: [`05-api.md`](05-api.md).

### 2.3 Shop, Mini App và bản phát hành
- **Shop** (`merchant`) là đơn vị tách dữ liệu. Mỗi shop có **đúng một Mini App**.
- Mini App có một **bản nháp** và nhiều **bản phát hành** bất biến. Khách chỉ thấy bản phát hành; nội dung (sản phẩm, dịch vụ, tin tức) thì hiện ngay không cần xuất bản (BR-030).
- Mọi shop chạy trong **một Mini App chung** của nền tảng, phân biệt bằng `merchantId` ([ADR-001](decisions.md) D1). Gói "App Zalo riêng" (mô hình A) để sau.

---

## 3. Nỗi đau và lộ trình

| Mốc | Nỗi đau của chủ shop | Giải pháp |
|:---:|---|---|
| **🟢 Đã chạy local** | Không biết lập trình, không có app riêng | Builder kéo thả 11 loại khối, 4 mẫu theo ngành, xem trước bằng QR (BR-035, BR-036, BR-040) |
| | Nhập sản phẩm tay rất lâu | Nhập và xuất CSV tối đa 500 dòng (BR-038) |
| | Chốt đơn qua tin nhắn, tính tiền sai | Giỏ hàng, máy chủ tính giá, mã đơn `DH-…` (BR-010) |
| | Đối soát chuyển khoản bằng mắt, sót tiền | VietQR + SePay tự khớp đơn; giao dịch lạ vào danh sách cần xem (BR-013, BR-017) |
| | Khách đặt lịch trùng giờ, quên hẹn | Giờ trống theo sức chứa, nhân viên, thư nhắc (BR-020…027) |
| | Không biết có đơn mới | Báo trên Portal + thư email (BR-015, BR-016) |
| | Bị ép trả trước 12 tháng | Gói miễn phí + mua từng tiện ích bằng Credit (BR-060…064) |
| **🟢 T1–T3** | Mở ra Internet an toàn, quên mật khẩu, triển khai được | Giới hạn tần suất, đặt lại mật khẩu, xác minh email, Docker, sao lưu ([`08-pilot.md`](08-pilot.md)) |
| **🔴 T4** | App phải chạy thật trong Zalo | zmp-sdk, đăng nhập Zalo, bản Testing. Chờ App ID (Q08) |
| **🔴 T5–T6** | Tài khoản chủ shop bị chiếm; chưa có điều khoản | 2FA (tùy chọn, bật ở Cài đặt), mời thành viên; điều khoản dịch vụ, chính sách dữ liệu |
| **🔴 Sau pilot** | Hết hàng vẫn bán; dữ liệu phải ở VN; lên Production | Tồn kho, hạ tầng tại VN, tuân thủ ADR-001 D5, nộp Production ([`09-sau-pilot.md`](09-sau-pilot.md)) |

---

## 4. Những điều KHÔNG làm

1. **Không** giữ hay thu hộ tiền của khách. Tiền chuyển khoản đi thẳng vào tài khoản của shop; nền tảng chỉ ghi nhận giao dịch SePay báo về ([ADR-001](decisions.md) D3). Riêng tiền nạp Credit là tiền shop trả cho nền tảng.
2. **Không** làm sàn thương mại điện tử đa shop: khách không duyệt hàng chéo giữa các shop, không có giỏ hàng chung.
3. **Không** bật tính năng mới bằng cấu hình. Cấu hình chỉ đổi nội dung và bố cục trong tập khối của runtime đã duyệt; thêm loại khối thì build runtime mới ([ADR-001](decisions.md) D2). Không iframe, không tải mã từ xa.
4. **Không** điều hướng khách ra website ngoài từ Mini App, trừ trang chính sách.
5. **Không** nhận shop thuộc ngành Zalo cấm; ngành hạn chế phải duyệt trước hoặc dùng app riêng.
6. **Không** sao chép toàn bộ 30+ module của đối thủ. Chưa làm: Loyalty, Affiliate, MiniGame, MiniChat, ZNS, Flash Sale, bảo hành điện tử, giao vận. Chỉ thêm khi nghiên cứu người dùng cho thấy cần.
7. **Không** dùng chung repo, DB, hạ tầng với PhongNhungTicket. Mã PNTicket chỉ được chép có chọn lọc.
8. **Không** trả bí mật về trình duyệt: mật khẩu, refresh token, khóa webhook, mật khẩu SMTP của shop (BR-004).
9. **Không** dùng DB production hay shop thật để kiểm thử.
10. **Không** tích hợp hóa đơn điện tử tự động trong pilot. Hóa đơn Credit do quản trị nền tảng ghi số tay (BR-064).

---

## 5. Bản đồ nghiệp vụ

```
                    PORTAL (chủ shop, nhân viên)                         MINI APP (khách, trong Zalo)
 ┌──────────────────────────────────────────────────────────┐      ┌──────────────────────────────────┐
 │ Kho mẫu → Builder (nháp) ──Xuất bản──► Bản phát hành ────┼─────►│ miniapp-launch?merchantId=…      │
 │ Nội dung: sản phẩm, dịch vụ, tin, chi nhánh, CSV, ảnh ──┼─────►│ Trang chủ, danh mục, sản phẩm    │
 │ Đơn hàng ◄───────────────────────────────────────────────┼──────│ Giỏ hàng → Đặt đơn (COD / CK)    │
 │ Lịch hẹn ◄───────────────────────────────────────────────┼──────│ Chọn dịch vụ → giờ trống → Đặt   │
 │ Tiền vào (SePay) ──khớp mã đơn──► đơn "đã trả"           │      │ Mã VietQR + chờ xác nhận         │
 │ Gói, tiện ích, Ví Credit, hóa đơn                        │      └──────────────────────────────────┘
 └──────────────────────────────────────────────────────────┘
        │ thư báo đơn mới / đã trả / lịch mới / nhắc lịch (SMTP của shop)
        ▼
   Email chủ shop
```

### 5.1 Luồng chính

**Luồng 1 — Dựng app.** Đăng ký → chọn mẫu ngành (tạo shop, nháp và nội dung mẫu) → sửa trong Builder → xem trước bằng QR (mã 30 phút) → xác minh email → Xuất bản. Sai thì rollback về bản cũ (BR-008, BR-036, BR-037, BR-040).

**Luồng 2 — Bán hàng.** Khách chọn sản phẩm, biến thể → giỏ hàng → nhập tên, SĐT, địa chỉ → chọn COD hoặc chuyển khoản. Máy chủ tính lại giá; lệch thì báo `PRICE_CHANGED`. Chuyển khoản: Mini App hiện VietQR có mã đơn; SePay báo tiền vào → tự cộng `paid_amount` (BR-010…017).

**Luồng 3 — Đặt lịch.** Khách chọn dịch vụ → ngày → giờ trống (theo giờ mở cửa, bước giờ, sức chứa, nhân viên) → đặt. Shop xác nhận, đổi giờ, đánh dấu xong hoặc vắng. Thư nhắc gửi trước giờ hẹn (BR-020…027).

**Luồng 4 — Credit.** Shop chuyển khoản với nội dung `NAP…` → SePay báo vào tài khoản nền tảng → cộng Credit, tạo hóa đơn chờ xuất → shop dùng Credit mua tiện ích (thêm dung lượng, chi nhánh) 12 tháng (BR-061…064).

---

## 6. Ranh giới pháp lý

Đã đọc 4 văn bản của Zalo; tóm tắt và quyết định ở [ADR-001](decisions.md). Những điểm định hình sản phẩm:
- **Nền tảng là bên chịu trách nhiệm cuối cùng** khi mọi shop chạy trong app chung. Một shop vi phạm có thể làm cả app bị gỡ.
- **Dữ liệu cá nhân phải xử lý và lưu tại Việt Nam.** Pilot đang chạy tạm trên VPS dùng chung với dữ liệu thử; Production phải chuyển hạ tầng về VN ([ADR-001](decisions.md) D4).
- **Xin đồng ý trước** khi gọi API lấy SĐT, Follow OA, gửi thông báo; người dùng từ chối thì app không tự thoát.
- **Không trung gian thanh toán**: tiền đi thẳng tới shop (D3).
- **Thông tin nhà phát triển và kênh khiếu nại** hiển thị trong Mini App; xác nhận khiếu nại trong 3 ngày làm việc, trả lời trong 7 ngày (D5).
- Nghị định 13/2023 về dữ liệu cá nhân: điều khoản xử lý dữ liệu với shop, xuất và xóa dữ liệu (T6, sau pilot).
- Hóa đơn VAT cho tiền nạp Credit: ghi tay trong pilot; tích hợp hóa đơn điện tử để sau.

Phần trên là diễn giải, không phải ý kiến pháp lý. Câu hỏi còn chờ Zalo trả lời: [`open-questions.md`](open-questions.md).

---

## 7. Rủi ro và nguyên tắc an toàn

| Rủi ro | Mức | Cách giảm |
|---|:---:|---|
| Chính sách Zalo: thẩm định, App ID, đổi API, thu hồi quyền | **Cao** | Pilot ở bản Testing; tách lớp adapter Zalo; runtime cố định tập khối (ADR-001 D2) |
| Lộ dữ liệu giữa các shop | **Cao** | RLS + role không vượt RLS + FK kép + test chéo tenant (BR-050) |
| Một người phát triển, phạm vi lớn | **Cao** | Lộ trình T1–T6 hẹp; modular monolith; chép có chọn lọc từ PNTicket |
| Đối thủ đã có nhiều khách | Cao | Trả theo tiện ích, thanh toán tự đối soát, đặt lịch thật, minh bạch sở hữu app |
| Thẩm định Zalo chậm hoặc từ chối | Vừa | Mẫu đã qua thẩm định; checklist trước khi nộp |
| Dữ liệu cá nhân, Nghị định 13 | Vừa | Đồng ý trước, xuất/xóa dữ liệu, điều khoản (T6) |
| Pilot chạy trên VPS dùng chung với PNTicket | Vừa | Container và DB riêng; không đụng container PNTicket; chỉ dữ liệu thử |
| Mất dữ liệu | Vừa | Sao lưu hằng ngày, đã diễn tập khôi phục (T3) |
| SePay, SMTP mới kiểm bằng giả lập | Vừa | Chạy thử với dịch vụ thật trước khi mở cho shop thật (Q10, Q11) |

---

## 8. Phụ lục A — Đối thủ tham chiếu: miniapp.vn

> Khảo sát ngày 03/12/2026. Nguồn: 6 trang công khai của miniapp.vn (trang chủ, /bang-gia, /miniapp-builder, /zalo-mini-app, /api-tich-hop, /faq) và builder.miniapp.vn. Số liệu do nhà cung cấp tự công bố, **chưa kiểm chứng độc lập**. Chép nguyên văn từ bản phân tích 03/12.

**Định vị.** Nền tảng no-code tạo và vận hành Zalo Mini App cho doanh nghiệp Việt Nam. Trang chủ có badge "Zalo Official Partner" (chưa xác minh). Sản phẩm gồm 5 phần: **Builder kéo thả**, **CMS/Portal**, **Merchant App** (app cho nhân viên xử lý đơn), **kho Add-on**, **API & tích hợp**.

**Ngành mục tiêu.** Bán lẻ, F&B, Spa & Salon, Giáo dục, Y tế, FMCG, Bất động sản, Du lịch & Khách sạn, Ô tô, Chính quyền.

**Module.**

| Nhóm | Tính năng |
|---|---|
| Builder | Component (Banner, Danh mục, Sản phẩm, Video, Form, Tabs, Ưu đãi…), "100+ mẫu", preview mobile realtime, đổi màu/logo |
| Bán hàng | Sản phẩm không giới hạn, giỏ hàng/đặt hàng, Flash Sale, voucher, đánh giá, blog, nhiều chi nhánh, QR riêng từng điểm bán, phân quyền nhân viên |
| Thanh toán | COD, chuyển khoản, ZaloPay (gói Performance). **Không thấy** VNPay/MoMo |
| Loyalty | Tích điểm, hạng thành viên, voucher theo hạng, đổi quà |
| Marketing | MiniGame (vòng quay, lì xì), Affiliate/CTV tối đa 10 cấp, giới thiệu bạn bè |
| CSKH | ZNS/ZBS (đơn hàng, tích điểm, nhắc lịch), automation, AI chatbot, chat qua OA |
| Khác | Booking, bảo hành điện tử/check chính hãng, báo cáo, REST API + webhook ký xác thực |

**Bảng giá (đã gồm VAT, trả tối thiểu 12 tháng; trả 24 tháng giảm 24%, 36 tháng giảm 36%).**

| Gói | Giá/tháng | Trả trước 12 tháng | Điểm chính |
|---|---|---|---|
| Tinh Gọn | 500.000đ | 6.000.000đ | 15 tính năng cơ bản, 1 GB, 2 mẫu ZBS |
| Performance | 1.500.000đ | 18.000.000đ | 10 GB, Affiliate 10 cấp, MiniGame 500 lượt, Open API, ZaloPay, ZBS automation |
| Enterprise | Liên hệ | — | On-premise/Cloud, SLA |
| Add-on | 200.000–500.000đ/tháng | — | Loyalty 300k, Affiliate 400k, AI Chatbot 500k, ZNS 300k, Booking 300k, Bảo hành 300k, MiniGame 300k, Flash Sale 200k |

**Onboarding.** Chọn mẫu → kéo thả → cấu hình → xem trước → "Xuất bản 1 chạm". Trang chủ ghi triển khai trong 7 ngày (có tư vấn, đào tạo). Dùng thử 7 ngày, không cần thẻ.

**Số liệu tự công bố.** "10.000+ doanh nghiệp", "2.500+ Mini App đã khởi tạo", "99.9% uptime". Case study gồm Highlands, PNJ, Long Châu, FPT Shop…, chưa kiểm chứng.

### A.1 Kiểm tra thực tế builder.miniapp.vn (03/12/2026, tài khoản của chủ dự án, chỉ xem, không lưu/xuất bản/mua)

**Kết luận: builder.miniapp.vn chính là sản phẩm của miniapp.vn.** Cùng thương hiệu, cùng hotline 0901 888 903, gói và add-on khớp với trang marketing. Trang marketing là phần bán hàng; builder là phần sản phẩm tự phục vụ.

**Kiến trúc quan sát được (từ trình duyệt):**

| Thành phần | Quan sát | Ý nghĩa cho mình |
|---|---|---|
| Portal/Builder | Next.js App Router (RSC), font Be Vietnam Pro, GA4 + Google Ads | Khớp với stack dashboard đang dùng (Next.js) |
| API riêng | `saas-api.miniapp.vn/v1/` chia `manage/*` (chủ shop, cần đăng nhập) và `public/*` (Mini App gọi, lọc theo `merchantId`) | Tách 2 nhóm API: **Manage API** và **Public/Storefront API** |
| Endpoint thấy được | `manage/apps/{appId}`, `manage/apps/{appId}/draft`, `manage/app-store/items`, `manage/entitlements/summary`, `public/miniapp-launch`, `public/banners?merchantId=`, `public/services?merchantId=&sortBy=sortOrder` | Draft tách khỏi bản phát hành; quyền lợi theo **entitlements**; Mini App gọi `miniapp-launch` lúc khởi động để lấy cấu hình |
| Lưu ảnh | Cloudflare R2 (`*.r2.dev`) | R2/S3 cho ảnh và tài nguyên |
| Định danh | `appId` (UUIDv7, dạng `01a2…`) tách khỏi `merchantId` (UUIDv7); một merchant có thể có nhiều sản phẩm (**Mini App** và **Website**) | Dùng UUIDv7 làm khóa; phân biệt `merchant` (tenant) với `app` (kênh) |
| **Xuất bản** | Link app đã xuất bản: `zalo.me/s/<ZaloAppID chung>/?merchantId=<uuid>` | **Mặc định mọi shop dùng chung một Zalo Mini App của nền tảng** (mục "Ứng dụng chung"), runtime đọc `merchantId` từ query. Gói **"Ứng dụng Zalo riêng"** báo giá riêng, bán thêm |
| Đa nền tảng | Tiêu đề trang: "Tạo Mini App Zalo, Momo, V-App và TikTok Minis" | Runtime nên tách lớp adapter cho từng nền tảng (Zalo trước) |
| Điều khoản | Trang "Mini App của tôi" dẫn tới tài liệu Zalo: Developer Program Agreement, ngành hàng hạn chế, quy trình xác minh (miniapp.zaloplatforms.com) | Cần đọc 3 tài liệu này trước khi chọn mô hình "ứng dụng chung" |

**Trình chỉnh sửa (Builder):**
- Bố cục: cột trái là **cấu trúc trang** (danh sách khối, kéo để sắp xếp, xóa, "+ Thêm khối"), cài nền trang (màu/gradient/ảnh) và bật/tắt nút nổi MiniChat/MiniGame. Giữa là **khung điện thoại preview** (bấm vào khối để chọn, có nút đưa lên/xuống). Phải là **"Cấu hình phần tử"** (thuộc tính của khối đang chọn). Góc trái dưới là **QR preview** + "Copy URL preview" ("Realtime khi lưu"). Trên cùng có trạng thái **Nháp**, nút **Lưu** và **Xuất bản**.
- Ba bảng điều khiển: **Danh sách trang**, **Thanh điều hướng** (mẫu thanh tab; mục mặc định Trang chủ/Sản phẩm/Chat/Giỏ hàng/Cá nhân; màu, bo góc, viền, bóng, lề), **Cấu hình chung** (màu thương hiệu, bật MiniChat, bật MiniGame).
- **Thư viện 85 khối trong 15 nhóm:** Header 5, Banner 5, Thao tác nhanh 17, Danh mục 9, Sản phẩm 7, Ưu đãi 7, Flash Sale 2, Dịch vụ 5, Thẻ thành viên 3, Tin tức 6, Nội dung Zalo OA 6, CTA 3, Lợi ích & cam kết 4, Đối tác 4, Khác 2. Mỗi nhóm là **nhiều biến thể giao diện của cùng một kiểu dữ liệu** (ví dụ Banner 16:9 / 2:3 / 1:1 / 3:1 / Peek).
- Thuộc tính của khối (ví dụ "Ưu đãi"): màu tiêu đề/nhấn/nền, ẩn tiêu đề, ẩn "Xem tất cả", sắp xếp/ẩn từng mục, viền, bóng. Phần lớn là **style tokens**. Nội dung (sản phẩm, dịch vụ, banner) lấy từ dữ liệu CMS qua Public API, không nhập cứng trong khối.
- **22 trang hệ thống có sẵn** (thanh trang dưới đáy): Trang chủ, Sản phẩm, Dịch vụ, Tin tức, Zalo OA, Mã giảm giá, Đổi quà, Giỏ hàng, Cá nhân, Thông báo, Thẻ thành viên, Tiếp thị liên kết, Quản lý đơn hàng, Đặt dịch vụ, Địa chỉ, Chi nhánh, Phản ánh của tôi, Tạo phản ánh, Bảo hành của tôi, Khảo sát, Làm khảo sát, Lấy số thứ tự. Chỉ **Trang chủ** được kéo thả tự do; các trang nghiệp vụ là màn hình cố định có tùy biến giới hạn.
- Trình chỉnh sửa chặn màn hình hẹp ("Mở trên máy tính để chỉnh sửa").

**Thương mại trong builder:**
- **Ví Credit** (số dư hiện 0). Mẫu giao diện tính bằng Credit (giá gốc 1.390.000–1.890.000 Credit, đang miễn phí đến 31/12).
- **Tài nguyên/entitlements mặc định:** 1 GB, 1 chi nhánh, không hết hạn. Hạng mục quyền lợi: Ứng dụng chung, Ứng dụng Zalo riêng, MiniGame, MiniChat, Tiếp thị liên kết, Bảo hành điện tử.
- **Gói & tiện ích (app-store):** +5GB 149.000 Credit/12 tháng (giá gốc 199.000), +30GB 449.000, +100GB 899.000; +1 chi nhánh 499.000, +5 chi nhánh 1.499.000, +20 chi nhánh 4.999.000. MiniGame, MiniChat, Tiếp thị liên kết, Khảo sát, Lấy số thứ tự, Bảo hành điện tử (10.000 mã), Tên miền riêng, Ứng dụng Zalo riêng đều ghi "Liên hệ kích hoạt".
- Có sản phẩm thứ hai là **Website** (tên miền riêng + SSL).

**Chưa xem được:** nội dung JSON của bản nháp (lệnh gọi API bằng token phiên đăng nhập bị chặn; khung Browser không ghi lại các lệnh gọi khác tên miền); luồng "Xuất bản" và "Tạo ứng dụng" (không bấm, để tránh tạo dữ liệu thật); CMS sản phẩm/đơn hàng.

### A.2 Điểm yếu và cơ hội khác biệt

1. **Khóa 12 tháng trả trước.** Đây là rào cản lớn với SME. Cơ hội: gói theo tháng, hoặc gói miễn phí giới hạn đơn hàng.
2. **Thanh toán hẹp.** Chỉ có ZaloPay, COD và chuyển khoản. Cơ hội: **chuyển khoản tự đối soát qua VietQR/SePay**. Phần này PNTicket đã làm được; luồng này đã chép chọn lọc sang (BR-013).
3. **Chưa có giao vận.** Cơ hội: tích hợp GHN/GHTK/Ahamove.
4. **Không nói rõ quyền sở hữu Mini App** (App ID thuộc ai, ai nộp review). Cơ hội: cam kết minh bạch "app thuộc về bạn".
5. **Thông tin mâu thuẫn** (hotline, giờ hỗ trợ, gói "Starter" không tồn tại). Đây là dấu hiệu vận hành chưa chặt. Cơ hội: cạnh tranh bằng uy tín và tài liệu tốt.
6. **Builder chung chung, dàn trải 10+ ngành.** Cơ hội: **đi sâu theo ngành dọc**, có luồng nghiệp vụ thật (đặt vé, đặt lịch, gọi món tại bàn) thay vì chỉ trang giới thiệu sản phẩm.


### A.3 Định vị đề xuất ban đầu (03/12, trước khi chọn mẫu theo ngành)

Không nên sao chép toàn bộ 30+ module. Đề xuất: **"Nền tảng Mini App theo ngành dọc, kèm thanh toán tự đối soát"**.

- **Wedge (mũi nhọn).** Bắt đầu với 1–2 ngành có nghiệp vụ đặt chỗ hoặc giữ chỗ, nơi PNTicket đã có lõi: **vận tải (nhà xe, đặt vé)** và **dịch vụ đặt lịch (spa, salon, phòng khám)**. Sau đó mở sang F&B và bán lẻ.
- **Lợi thế sẵn có trong workspace.** Hệ thống phân quyền + 2FA, audit log, thanh toán đối soát (giữ chỗ, ân hạn, phân bổ khoản thu), báo cáo dashboard, quy trình deploy Mini App lên Zalo (`deploy-zalo.sh`), tùy biến màu thương hiệu (App#26 / Dashboard#41).
- **Mô hình giá thử nghiệm.** Miễn phí đến N đơn/tháng → 299k/tháng (trả theo tháng) → 899k/tháng → Enterprise. Add-on tính theo tháng. Mức giá phải kiểm chứng qua khảo sát ở Phụ lục B.


---

## 9. Phụ lục B — Kế hoạch nghiên cứu người dùng

> Kế hoạch lập ngày 03/12/2026 bằng skill `design:user-research`. Chưa thực hiện.


### B.1 Mục tiêu nghiên cứu
1. Chủ SME ở ngành wedge đang bán hàng, đặt lịch và chăm sóc khách trên Zalo như thế nào? Họ khổ ở đâu?
2. Mini App giải quyết "việc" gì cho họ (Jobs-to-be-done): có thêm đơn, giữ khách, giảm thao tác tay, hay chỉ để trông chuyên nghiệp?
3. Rào cản lớn nhất khi mua: giá, trả trước 12 tháng, sợ khó dùng, sợ phụ thuộc, hay quy trình Zalo?
4. Mức sẵn sàng chi trả và cấu trúc gói mong muốn.
5. Ai đã dùng miniapp.vn hoặc đối thủ: vì sao mua, vì sao bỏ?

### B.2 Phương pháp và mẫu

| Phương pháp | Đối tượng | Số lượng | Thời gian | Mục đích |
|---|---|---|---|---|
| Phỏng vấn sâu | Chủ/quản lý SME ở 2 ngành wedge (nhà xe; spa/salon/phòng khám) | 8 (4+4), thêm 2–3 người từng dùng đối thủ | 2–3 tuần | Hiểu quy trình, nỗi đau, JTBD |
| Khảo sát định lượng | SME qua nhóm Zalo/Facebook chủ shop | 100+ | 1–2 tuần | Định lượng nỗi đau, kênh bán, mức giá (Van Westendorp) |
| Usability test | 5–6 chủ shop | 5–6 | 1 tuần (cuối giai đoạn 1) | Kiểm thử Builder + wizard kết nối Zalo bằng prototype |
| Card sorting | Chủ shop | 15 | 1 tuần | Sắp xếp menu CMS (đơn, khách, marketing, cài đặt) |

**Tiêu chí chọn người tham gia.** Đang có Zalo OA hoặc bán qua Zalo cá nhân; 1–50 nhân viên; có ≥ 50 đơn hoặc lịch hẹn mỗi tháng; người ra quyết định mua phần mềm. Thù lao gợi ý: voucher 200–300k hoặc 3 tháng dùng miễn phí.

### B.3 Kịch bản phỏng vấn (45 phút)

**1. Làm quen (5').** Giới thiệu mục đích, xin phép ghi âm, nhấn mạnh "không có câu trả lời sai".

**2. Bối cảnh (10').**
- Anh/chị đang nhận đơn hoặc đặt lịch qua những kênh nào? Kênh nào ra nhiều tiền nhất?
- Kể lại đơn hàng hoặc lịch hẹn gần nhất, từ lúc khách nhắn đến lúc xong.
- Ai trong cửa hàng xử lý việc này? Mất bao lâu mỗi ngày?

**3. Đào sâu (20').**
- Việc nào khiến anh/chị bực nhất hoặc mất thời gian nhất? *(hỏi tiếp: lần gần nhất xảy ra là khi nào, thiệt hại bao nhiêu?)*
- Anh/chị đối soát chuyển khoản thế nào? Đã bao giờ nhầm hoặc sót tiền chưa?
- Làm sao để khách quay lại? Có tích điểm hay voucher không, làm bằng gì?
- Anh/chị đã thử phần mềm hay Mini App nào chưa? Vì sao chọn, vì sao bỏ? *(nếu đã dùng miniapp.vn: kể quá trình từ đăng ký đến khi app chạy trên Zalo)*
- Nếu có cây đũa thần cho việc bán hàng trên Zalo, anh/chị muốn nó làm gì?

**4. Phản hồi ý tưởng (10').** Cho xem prototype hoặc ảnh: app mẫu + màn Builder + màn "tiền về tự xác nhận đơn".
- Điều gì làm anh/chị muốn dùng ngay? Điều gì làm anh/chị ngần ngại?
- Với giá X/tháng, trả theo tháng, anh/chị thấy thế nào? Bắt buộc trả trước 12 tháng thì sao?
- Ai khác cần đồng ý trước khi anh/chị mua?

**5. Kết thúc (5').** Còn điều gì tôi nên hỏi mà chưa hỏi? Anh/chị có muốn tham gia chương trình pilot không? Có giới thiệu được 1–2 chủ shop khác không?

**Nguyên tắc khi phỏng vấn.** Hỏi về hành vi đã xảy ra, không hỏi giả định. Không bán hàng trong buổi phỏng vấn. Ghi lại nguyên văn câu nói quan trọng.

### B.4 Khảo sát (gợi ý câu hỏi)
1. Ngành, quy mô nhân sự, số đơn/lịch mỗi tháng.
2. Kênh bán (chọn nhiều): Zalo cá nhân, Zalo OA, Facebook, Shopee/TikTok Shop, website, tại quầy.
3. Mức độ đau (1–5) với: trả lời tin nhắn, chốt đơn, đối soát chuyển khoản, nhắc lịch, giữ chân khách, báo cáo.
4. Đã dùng Mini App/phần mềm bán hàng nào? Mức hài lòng?
5. Van Westendorp (4 câu về mức giá: rẻ đến mức nghi ngờ / rẻ / đắt nhưng vẫn mua / quá đắt).
6. Kiểu thanh toán ưa thích: theo tháng / theo năm có giảm giá / theo phần trăm doanh thu.
7. Để lại SĐT Zalo nếu muốn tham gia pilot.

### B.5 Tổng hợp và đầu ra
- **Affinity mapping** các ghi chú → chủ đề (nỗi đau, động cơ, rào cản, mong muốn).
- **JTBD** theo mẫu: "Khi [tình huống], tôi muốn [động cơ], để [kết quả]". Dùng để ưu tiên module.
- **Journey map**: "từ lúc biết đến Mini App → app chạy trên Zalo → đơn đầu tiên → tháng thứ 2". Đánh dấu điểm rơi rụng.
- **Ma trận tác động/công sức** → chốt phạm vi MVP (xem [`10-ke-hoach-goc.md`](10-ke-hoach-goc.md)).
- **Deliverable:** báo cáo tổng hợp (chủ đề, insight, khuyến nghị), highlight các câu nói tiêu biểu, quyết định go/no-go cho ngành wedge và khung giá.

### B.6 Tiến độ nghiên cứu

| Tuần | Việc |
|---|---|
| 1 | Chốt mục tiêu, tuyển người (nhóm Zalo chủ shop), soạn khảo sát |
| 2–3 | 8–10 phỏng vấn, mở khảo sát |
| 3 | Dùng thử đối thủ, tổng hợp affinity, JTBD |
| 4 | Báo cáo + quyết định; sau đó bắt đầu giai đoạn 1 |
