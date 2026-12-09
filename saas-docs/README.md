# SaaS Zalo Mini App — tài liệu sản phẩm

Đây là **nền tảng no-code cho doanh nghiệp nhỏ tạo Zalo Mini App**, lấy miniapp.vn làm tham chiếu. Chủ shop dựng giao diện, nhập nội dung, nhận đơn, nhận lịch hẹn và tiền chuyển khoản trên **Portal**. Khách của shop dùng **một Mini App chung**; app này đọc cấu hình của từng shop theo `merchantId` ([ADR-001](decisions.md)).

Toàn bộ dữ liệu nằm trong **một PostgreSQL**. Các shop tách nhau bằng **Row-Level Security** theo `merchant_id` (BR-050). Ứng dụng chạy bằng role `saas_app`, role này không có quyền vượt RLS.

Mã nguồn nằm ở các thư mục anh em trong cùng repo:
- `../saas-api`: NestJS.
- `../saas-portal`: Next.js, gồm cả BFF.
- `../saas-apps`: Mini App, viết bằng Vite + React.
- `../saas-shared`: hai gói dùng chung `@saas/schema` và `@saas/blocks`.
- `../saas-infra`: Docker và hướng dẫn triển khai.

Bản đồ thư mục ở [`../PROJECT_STRUCTURE.md`](../PROJECT_STRUCTURE.md).

## Việc gì đọc file nào

| Việc | Đọc |
|------|-----|
| Bắt đầu bất kỳ task nào | [`../CLAUDE.md`](../CLAUDE.md), [`AGENTS.md`](AGENTS.md), rồi file mốc [`08-pilot.md`](08-pilot.md) hoặc [`09-sau-pilot.md`](09-sau-pilot.md) |
| Làm một việc của lộ trình thử nghiệm (T1–T6) | [`08-pilot.md`](08-pilot.md) + [`02-rules.md`](02-rules.md) |
| Sửa luật nghiệp vụ: vai trò, đơn, thanh toán, lịch hẹn, nội dung, gói, Credit | [`02-rules.md`](02-rules.md) |
| Thêm bảng, cột, policy RLS | [`03-data-model.md`](03-data-model.md) + `../.kiro/backend_sys.md` |
| Hiểu đường đi của một request, đa tenant, xuất bản lên Zalo | [`04-architecture.md`](04-architecture.md) |
| Viết, sửa hoặc gọi endpoint | [`05-api.md`](05-api.md) |
| Làm màn hình Portal | [`06-ui-web.md`](06-ui-web.md) + `../.kiro/design_rules.md` |
| Làm màn hình Mini App | [`ui-mobile.md`](ui-mobile.md) |
| Chạy local | [`07-runbook.md`](07-runbook.md). Triển khai: [`../saas-infra/deploy/README.md`](../saas-infra/deploy/README.md) |
| Hiểu vì sao làm sản phẩm này, đối thủ, ranh giới pháp lý, rủi ro | [`01-product.md`](01-product.md) |
| Gặp chỗ chưa rõ | [`open-questions.md`](open-questions.md). Chưa có câu hỏi thì thêm vào, đừng tự quyết |
| Hiểu vì sao có một quyết định | [`decisions.md`](decisions.md) |
| Xem kế hoạch gốc ngày 03/12 (giai đoạn 0–9) | [`10-ke-hoach-goc.md`](10-ke-hoach-goc.md), chỉ để tra lịch sử |

## Mỗi sự thật một chỗ

| Loại thông tin | Chỉ nằm ở |
|----------------|-----------|
| Thuật ngữ, luật nghiệp vụ (`BR-xxx`) | [`02-rules.md`](02-rules.md) |
| Bảng, cột, ràng buộc, RLS, quyền của `saas_app` | [`03-data-model.md`](03-data-model.md); bản gốc là migration trong `../saas-api/src/db/migrations/` |
| Route, vai trò được gọi, payload, mã lỗi | [`05-api.md`](05-api.md) |
| Màn hình Portal / Mini App | [`06-ui-web.md`](06-ui-web.md) / [`ui-mobile.md`](ui-mobile.md) |
| Việc của từng mốc, điều kiện "Xong khi" | [`08-pilot.md`](08-pilot.md), [`09-sau-pilot.md`](09-sau-pilot.md) |
| Luật viết mã (cấu trúc, test, giao diện) | `../.kiro/*.md` |
| Trạng thái từng việc, phát hiện (`Sxx`) | `../task.md` |
| Kế hoạch trước khi sửa mã / kết quả và bằng chứng sau khi làm | `../proposal.md` / `../decision.md` |
| Câu hỏi mở (`Qxx`) | [`open-questions.md`](open-questions.md) |
| Quyết định kiến trúc (`ADR-xxx`) | [`decisions.md`](decisions.md) |

Các file khác chỉ trích mã hoặc đặt link tới những chỗ trên, không chép lại nội dung.

## Mốc

Lộ trình thử nghiệm được chủ dự án chốt ngày 06/12/2026. Mục tiêu là đưa sản phẩm lên **bản Testing của Zalo**, chạy với vài shop bằng dữ liệu thử. Hóa đơn điện tử để sau.

| Mốc | Nội dung | Trạng thái |
|-----|----------|-----------|
| T1 | Mở ra Internet an toàn: giới hạn tần suất theo IP, `trust proxy` | 🟢 06/12 |
| T2 | Quên mật khẩu, đặt lại mật khẩu, xác minh email | 🟢 06/12 |
| T3 | Đóng gói triển khai: Dockerfile, migrate, sao lưu và diễn tập khôi phục, CSP | 🟢 06/12 |
| T4 | Mini App chạy trong Zalo (zmp-sdk), đăng nhập khách, bản Testing | 🔴 chờ App ID (Q08) |
| T5 | Bắt buộc 2FA cho OWNER, mời thành viên | 🟢 08/12 |
| T6 | Bản nháp điều khoản dịch vụ và chính sách dữ liệu | 🔴 |
| Sau pilot | Tồn kho, hạ tầng đặt tại VN, tuân thủ ADR-001 D5, `openapi.yaml`, nộp bản Production | 🔴 [`09-sau-pilot.md`](09-sau-pilot.md) |

Những phần **đã chạy trên local** (DB dev) gồm:
- đăng ký và nhiều shop trên một tài khoản;
- Builder (nháp, xuất bản, rollback);
- nội dung (7 loại), ảnh, nhập/xuất CSV;
- đơn hàng COD và chuyển khoản tự đối soát qua SePay;
- đặt lịch;
- thư báo cho shop;
- Kho mẫu;
- gói, tiện ích, Ví Credit, hóa đơn Credit;
- trang quản trị nền tảng.

Riêng SePay và gửi thư mới được kiểm bằng **webhook giả lập** và **thư in ra log**, chưa chạy với dịch vụ thật (Q10, Q11).

## Cấu trúc

```
saas-docs/                 (phẳng; ảnh và file mẫu nằm trong 2 thư mục con)
├── README.md · AGENTS.md
├── 01-product.md          bài toán, người dùng, không làm gì, đối thủ, rủi ro, nghiên cứu người dùng
├── 02-rules.md            thuật ngữ + BR-xxx
├── 03-data-model.md       từng bảng/cột, RLS, quyền của role ứng dụng, hàm SECURITY DEFINER
├── 04-architecture.md     các thành phần, đường đi của request, đa tenant, bảo mật, xuất bản Zalo
├── 05-api.md              quy ước, mã lỗi, từng nhóm route kèm vai trò và payload
├── 06-ui-web.md           Portal: bản đồ màn hình, khung chung, từng màn
├── ui-mobile.md           Mini App: màn hình, điều hướng, giới hạn môi trường Zalo
├── 07-runbook.md          chạy local, cổng, biến môi trường, dữ liệu demo
├── 08-pilot.md            lộ trình thử nghiệm T1–T6: việc phải làm, Xong khi
├── 09-sau-pilot.md        việc sau pilot, nợ kỹ thuật được chấp nhận
├── 10-ke-hoach-goc.md     kế hoạch giai đoạn 0–9 ngày 03/12, chỉ để tra lịch sử
├── decisions.md           ADR-001, ADR-002
├── open-questions.md      câu hỏi mở Qxx, xếp theo mức chặn
├── images/                ảnh chụp tham chiếu
└── mau/san-pham.csv       file mẫu nhập sản phẩm
```
