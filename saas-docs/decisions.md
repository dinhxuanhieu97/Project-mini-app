# Quyết định kiến trúc (ADR)

> **Đọc file này khi:** định làm điều gì đi ngược một nguyên tắc lớn (mô hình xuất bản, nơi đặt dữ liệu, cấu trúc thư mục), hoặc cần biết vì sao hệ thống được dựng như hiện nay.
> **Nguồn sự thật cho:** các quyết định kiến trúc đã chốt hoặc đang đề xuất, lý do và hệ quả.
> **Không chứa:** quyết định nhỏ theo từng việc kèm kết quả test (xem [`../decision.md`](../decision.md)), câu hỏi chưa có trả lời (xem [`open-questions.md`](open-questions.md)).

## Danh sách

| Mã | Quyết định | Trạng thái | Ngày |
|---|---|---|---|
| [ADR-001](#adr-001-mô-hình-xuất-bản-mini-app-và-ranh-giới-pháp-lý) | Một Mini App chung cho nhiều shop (`merchantId`), dữ liệu đặt tại VN, tuân thủ Zalo từ đầu | Đề xuất — dùng cho local và bản Testing; chờ Zalo trả lời Q04–Q07 trước Production | 03/12/2026 |
| [ADR-002](#adr-002-cấu-trúc-thư-mục-và-phân-lớp) | Một repo, một pnpm workspace; `saas-*` ở gốc; API và Portal theo feature; controller không truy vấn DB | Chấp nhận | 07/12/2026 |

**Luật:** ADR đã chấp nhận thì không sửa nội dung; đổi ý thì **thêm ADR mới** ở cuối file và ghi "thay bởi ADR-xxx" vào trạng thái của ADR cũ. Mã ADR không xóa, không dùng lại. ADR tiếp theo: **ADR-003**.

Khung viết ADR mới: trạng thái · ngày · người quyết định · bối cảnh · quyết định · hệ quả · khi nào cần xem lại.

---

## ADR-001: Mô hình xuất bản Mini App và ranh giới pháp lý

- **Trạng thái:** Đề xuất, chờ Zalo xác nhận 4 câu hỏi ở mục "Câu hỏi mở" trước khi lên Production. Được phép dùng cho phát triển local và bản Testing.
- **Ngày:** 03/12/2026
- **Nguồn:** đã đọc đủ 4 văn bản của Zalo:
  - **P1** Thỏa thuận chương trình nhà phát triển (cập nhật 25/09/2026)
  - **P2** Danh mục hàng hóa/dịch vụ cấm, hạn chế, có điều kiện (15/04/2025)
  - **P3** Quy trình xác thực (04/12/2025)
  - **P4** Thỏa thuận xử lý dữ liệu công khai (04/12/2025)

  Tất cả tại `miniapp.zaloplatforms.com/documents/zalo-mini-app-developer-program-agreement/…`. **Chưa đọc:** "Quy chế Sàn TMĐT Zalo Mini App" (PDF mà P1 dẫn chiếu nhiều lần), `/documents/payment/`, `/documents/api/`.
  - Phần trích dẫn dưới đây là diễn giải ngắn, không phải ý kiến pháp lý.

### Bối cảnh

Đối thủ (builder.miniapp.vn) chạy mọi shop trong **một Zalo Mini App chung** (`zalo.me/s/<appId>/?merchantId=…`) và bán thêm gói "Ứng dụng Zalo riêng". Câu hỏi đặt ra: mô hình này có phù hợp điều khoản Zalo không, và kéo theo những ràng buộc gì cho thiết kế?

### Những gì điều khoản nói

1. **Không có điều khoản nào cho phép hay cấm rõ "một Mini App, nhiều merchant".** Các từ SaaS, white-label, marketplace, nền tảng tạo Mini App đều không xuất hiện trong P1–P4. Mặc định là mỗi nhà phát triển vận hành Mini App của mình (P1 Đ.1.1).
2. **Nền tảng là bên chịu trách nhiệm cuối cùng.** Nếu nền tảng sở hữu app chung, mọi nghĩa vụ về nội dung, giao dịch, khiếu nại và dữ liệu của tất cả merchant đổ về nền tảng. Merchant được coi là bên được ủy quyền mà nền tảng phải giám sát (P1 Đ.1.3, 8.2(b)(e)(g)(i), 14.5).
3. **Rủi ro lây lan.** Zalo có thể gỡ hoặc **xóa vĩnh viễn** Mini App và đình chỉ tài khoản nhà phát triển (P1 Đ.11.2). Nếu một merchant vi phạm trong app chung, mọi merchant khác cùng bị ảnh hưởng.
4. **Thay đổi tính năng/giao diện phải thẩm định lại** (P1 Đ.5.2(b)). **Cấm** dùng iframe hay "bật tắt ẩn trong API" để thay đổi tính năng nhằm né kiểm duyệt (P1 Đ.7.3). Zalo kiểm duyệt trước nội dung hàng hóa/dịch vụ (P1 Đ.11.1).
5. **Xác thực:** chủ Mini App bắt buộc xác thực (giấy phép kinh doanh + giấy tờ người đại diện, hoặc qua OA doanh nghiệp). Ngành có điều kiện cần giấy phép riêng (P3 Đ.2). P3 viết rằng "thương nhân trên sàn" phải xác thực, nên **có thể từng merchant đều phải xác thực**. "Sàn TMĐT đa ngành" cần **giấy phép sàn TMĐT**; "trung gian thanh toán" cần giấy phép tương ứng (P3).
6. **Ngành cấm/hạn chế** (P2): game bị cấm; rượu bia, thuốc lá, karaoke bị hạn chế hiển thị; thuốc/dược theo mục 23 có thể không được có chức năng mua bán; mỹ phẩm và TPCN cần nhãn, công bố và câu cảnh báo.
7. **Dữ liệu cá nhân:**
   - Phải **xử lý và lưu trữ trong lãnh thổ Việt Nam**, cấm hệ thống nhận dữ liệu có IP ngoài Việt Nam (P1 Đ.5.3.3(b), Đ.7.5).
   - Chỉ gọi API nhạy cảm (SĐT, Follow OA, thông báo) **sau khi người dùng đồng ý**. Người dùng từ chối thì app không được tự thoát.
   - Không chia sẻ dữ liệu giữa các bên khi chưa có đồng ý.
   - Khi ngừng vận hành, **xóa trong 24 giờ**.
   - Phản hồi yêu cầu của chủ thể dữ liệu trong **72 giờ**; báo Zalo về sự cố trong **24 giờ** (P4).
8. **Thanh toán/điều hướng:**
   - Zalo không giữ tiền.
   - Cấm cơ chế thanh toán chưa được cấp phép (P1 Đ.7.7).
   - **Cấm điều hướng người dùng ra website hoặc dịch vụ bên ngoài**, trừ tài liệu như chính sách bảo mật (P1 Đ.8.2(j)).
   - Chỉ đăng nhập bằng Zalo (P1 Đ.5.4(a)).
9. **Hiển thị thông tin nhà phát triển** trong Mini App (tên, mã số doanh nghiệp, địa chỉ, SĐT, kênh khiếu nại) (P1 Đ.5.5(a)). **Khiếu nại:** xác nhận tiếp nhận trong 3 ngày làm việc, trả lời trong 7 ngày làm việc (P1 Đ.14.3.1).
10. **Tên app:** không chứa nhãn hiệu người khác khi chưa được phép, không emoji hay ký tự đặc biệt (P1 Đ.5.3.1).

### Quyết định

**D1. Phát triển và Testing dùng mô hình B (một app chung + `merchantId`). Production chỉ bật mô hình B sau khi Zalo trả lời các câu hỏi mở.** Kiến trúc phải chuyển được sang **mô hình A (mỗi merchant một Zalo App ID)** mà không viết lại:
- Runtime nhận `merchantId` từ **một trong hai nguồn**: (a) query hoặc deeplink trong app chung; (b) hằng số đóng gói lúc build cho app riêng. Phần còn lại của runtime không phân biệt hai nguồn này.
- Bảng `zalo_apps(merchant_id NULL = app chung, zalo_app_id, …)` ánh xạ App ID sang merchant.

**D2. Cấu hình động chỉ thay đổi *nội dung và bố cục*, không bật tính năng mới chưa thẩm định.**
- Tập khối và trang hệ thống mà runtime hỗ trợ được **cố định theo phiên bản runtime** đã Zalo duyệt. Thêm loại khối hay tính năng mới thì phải build runtime mới và nộp thẩm định.
- App Config chỉ chọn trong tập đó. API kiểm tra `runtimeVersion` và từ chối config có khối mà runtime đang chạy không hỗ trợ.
- **Không dùng iframe** và không tải mã từ xa.

**D3. Tiền đi thẳng tới merchant; nền tảng không thu hộ.**
- Chuyển khoản VietQR vào tài khoản của merchant, đối soát qua webhook. ZaloPay hay cổng khác do merchant tự đăng ký.
- Tránh rơi vào nhóm trung gian thanh toán. Checkout không chuyển người dùng ra website ngoài.

**D4. Dữ liệu và hạ tầng production đặt tại Việt Nam.**
- Dùng DB, máy chủ ứng dụng và lưu trữ ảnh tại Việt Nam (VD Viettel IDC, VNPT, FPT Cloud, BizFly).
- Railway và Cloudflare R2 **chỉ dùng cho dev/staging với dữ liệu giả**. Phương án lưu trữ trong kế hoạch được điều chỉnh theo.

**D5. Tuân thủ đưa vào sản phẩm từ đầu:**
- **Đồng ý trước khi lấy dữ liệu:** màn hình xin đồng ý trước khi gọi API SĐT, Follow OA hay thông báo. Lưu thời điểm và mục đích đồng ý (`consents`).
- **Tách dữ liệu theo merchant:** RLS theo `merchant_id`. Định danh khách là `(merchant_id, zalo_user_id)`, không gộp dữ liệu khách giữa các merchant.
- **Thông tin hiển thị trong app:** trang "Thông tin" hiện cả thông tin nhà phát triển (nền tảng) và thông tin của merchant.
- **Khiếu nại theo merchant:** kênh khiếu nại riêng từng merchant, đếm thời hạn 3 và 7 ngày làm việc.
- **Xóa dữ liệu:** chức năng xóa toàn bộ dữ liệu của một merchant trong 24 giờ.
- **Xác thực và kiểm duyệt merchant:** thu giấy phép kinh doanh, giấy tờ người đại diện và giấy phép ngành; danh mục ngành cấm/hạn chế theo P2. **Duyệt trước** sản phẩm hoặc dịch vụ thuộc nhóm có điều kiện.
- **Nhật ký:** lưu nhật ký hoạt động ≥ 12 tháng và thông tin hợp đồng ≥ 3 năm (P1 Đ.8.2(l)).

**D6. Gói "App Zalo riêng" (mô hình A)** dành cho merchant muốn tự chịu trách nhiệm trước Zalo hoặc thuộc ngành nhạy cảm. Gói này giảm rủi ro lây lan cho app chung.

### Hệ quả

- **Tốt:**
  - Onboarding nhanh, demo được ngay.
  - Kiến trúc mở sẵn đường sang mô hình A.
  - Tránh được giấy phép trung gian thanh toán.
- **Chi phí:**
  - Phải có quy trình xác thực và kiểm duyệt merchant cùng các module tuân thủ.
  - Hạ tầng production đặt tại Việt Nam đắt và kém tiện hơn Railway.
  - Một số ngành (rượu bia, dược, game) phải từ chối hoặc chuyển sang app riêng.
- **Rủi ro còn lại:**
  - Zalo có thể coi app chung là "sàn TMĐT đa ngành", khi đó cần giấy phép sàn TMĐT (thủ tục với Bộ Công Thương).
  - Một merchant vi phạm có thể làm mất app chung.

### Câu hỏi mở (hỏi Zalo trước khi lên Production)

1. Một Mini App phục vụ nhiều merchant (nền tảng SaaS) có được phép không? Có cần giấy phép sàn TMĐT không? Mỗi merchant có phải xác thực hay có tài khoản nhà phát triển riêng không?
2. Cấu hình phía server theo `merchantId` (đổi bố cục, màu, nội dung trong tập khối đã duyệt) có cần thẩm định lại không? Ranh giới giữa "nội dung" và "tính năng" nằm ở đâu?
3. Thông tin nhà phát triển (Đ.5.5(a)) hiển thị theo nền tảng, theo merchant, hay cả hai?
4. Có ràng buộc gì trong "Quy chế Sàn TMĐT Zalo Mini App" và tài liệu thanh toán (`/documents/payment/`) cho mô hình này không?

### Việc kéo theo

- Cập nhật kế hoạch từng bước: Giai đoạn 9 thêm "hạ tầng VN", "xác thực/kiểm duyệt merchant", "consent", "xóa dữ liệu 24h".
- Ghi phát hiện S04–S06 trong `task.md` (gốc repo).

---

## ADR-002: Cấu trúc thư mục và phân lớp

- **Trạng thái:** Chấp nhận (07/12/2026, chủ dự án duyệt từng bước; thay file kế hoạch `ke-hoach-cau-truc-thu-muc.md` cũ).
- **Khung:** `ARCHITECTURE_TEMPLATE.md` ở gốc repo. Chi tiết thực hiện, test và bằng chứng: `decision.md` mục [S103], [S105], [S128].

### Quyết định
1. **Một repo, một pnpm workspace**, gốc chia theo vai trò: `saas-api` (backend), `saas-portal` (web cho chủ shop + BFF), `saas-apps` (Zalo Mini App), `saas-shared` (`schema`, `blocks` dùng chung), `saas-infra` (Docker, triển khai), `saas-docs` (tài liệu này). Không tách ba repo như khung vì `@saas/schema` được ba app nạp thẳng mã nguồn; tách thì phải phát hành gói riêng.
2. **Backend theo feature** (`saas-api/src/<feature>/`), kiểu NestJS: module, controller, service. Controller chỉ kiểm quyền, nhận tham số, gọi service; **mọi truy vấn DB nằm trong service** (test chặn `saas-api/src/common/controller-layering.spec.ts`). Không đổi sang bố cục Go (`cmd/`, `internal/`) của khung.
3. **Portal theo feature**: `saas-portal/features/<feature>/{components,lib}`, tên trùng feature API (`builder` ứng với `apps`, `overview` là trang ghép); dùng chung ở `components/ui/`, `components/layout/`, `lib/` (test chặn `saas-portal/lib/structure.spec.ts`). Trang sau đăng nhập nằm trong route group `saas-portal/app/(admin)/`, `layout.tsx` của nhóm bọc `Shell` một lần; page không tự bọc (08/12/2026, chủ dự án duyệt; `decision.md` [S128]).
4. **Tài liệu phẳng** trong `saas-docs/` theo mẫu: product → rules → data-model là gốc; architecture, api, ui dẫn xuất. Ba file ghi chép làm việc (`task.md`, `proposal.md`, `decision.md`) ở gốc repo theo `CLAUDE.md`.

### Lệch khung có chủ đích
- Phản hồi thành công trả thẳng dữ liệu, lỗi là `{code, message, issues}` (không `{data}`, không Problem Details): đổi sẽ đụng API, Portal, Mini App và toàn bộ test; xem lại sau pilot.
- Chưa có `openapi.yaml`; bảng route trong [05-api.md](05-api.md) sinh từ mã. Viết sau pilot.
- Test đặt tên `*.spec.ts` (khung: `*.test.ts`); proxy BFF là `/api/proxy/*` (khung: `/api/be/*`); môi trường đổi bằng nhiều biến (`API_URL`, `VITE_API_URL`…), chưa có `APP_ENV`.
- Còn import chéo giữa feature Portal (S104 trong `task.md`).

### Hệ quả
- Đường dẫn trong Dockerfile, compose, tài liệu đổi theo (S105). Máy chủ đang chạy từ `infra/deploy` phải chuyển `.env` và `backups/` sang `saas-infra/deploy` ở lần cập nhật kế tiếp (`saas-infra/deploy/README.md`).
