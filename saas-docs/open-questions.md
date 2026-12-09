# Câu hỏi mở

> **Đọc file này khi:** gặp chỗ chưa rõ trong lúc làm task, hoặc trước khi bắt đầu một mốc T hay lên Production.
> **Nguồn sự thật cho:** câu hỏi **chưa có câu trả lời**, cần chủ dự án hoặc bên ngoài (Zalo, kế toán, luật sư) quyết, xếp theo mức chặn.
> **Không chứa:** lỗi và việc kỹ thuật đang mở (xem mục **Phát hiện mới** trong [`../task.md`](../task.md)), quyết định đã chốt (xem [`decisions.md`](decisions.md)).

Gặp câu hỏi mới thì thêm vào đúng nhóm. Trả lời xong thì ghi kết luận vào file nguồn sự thật ([`02-rules.md`](02-rules.md), [`03-data-model.md`](03-data-model.md), [`decisions.md`](decisions.md), [`08-pilot.md`](08-pilot.md)) rồi **xóa dòng câu hỏi**. Mã `Q` không dùng lại. Câu hỏi tiếp theo: **Q13**.

---

## 🔴 Chặn lộ trình thử nghiệm (T1–T6)

**Chủ dự án (08/12):** sẽ cung cấp Q08, Q11, Q12 khi sẵn sàng phát hành. Trong lúc chờ, làm T5, T6 và phần bọc `zmp-sdk` của T4 (không cần App ID).

| Mã | Câu hỏi | Chặn gì | Ghi chú |
|---|---|---|---|
| Q08 | Khi nào có Zalo OA và Mini App đăng ký xong (App ID, mã OA)? Ai đứng tên đăng ký? | **Ngày phát hành** (08/12: chỉ phát hành trong Zalo); T4 phần chạy thật; S100; thông báo qua Zalo (S49) | Bước 0.2. Phần bọc `zmp-sdk` làm trước được |
| Q11 | Nhà cung cấp gửi thư của nền tảng: Brevo cho thử nghiệm đã đủ chưa, và có cần nhà cung cấp tại VN khi có dữ liệu thật không? | Thư thật của T2 (S48), nhắc gói, nhắc hóa đơn | **08/12:** thử nghiệm dùng Brevo, đã gửi thật (S48). Còn mở: nhà cung cấp tại VN khi có dữ liệu thật. Thư chứa email, tên khách là dữ liệu cá nhân (S04) |
| Q12 | Máy chủ thử nghiệm đặt ở đâu, và bản sao lưu chép ra đâu? | Đưa lên Internet; S90 | Thử nghiệm với dữ liệu thử chưa bắt buộc ở VN; dữ liệu thật thì bắt buộc (ADR-001 D4) |

## 🟠 Chặn lên Production (dữ liệu thật, tiền thật)

| Mã | Câu hỏi | Chặn gì | Ghi chú |
|---|---|---|---|
| Q04 | Một Mini App phục vụ nhiều merchant có được phép không; có cần giấy phép sàn TMĐT; merchant có phải xác thực riêng? | Production; quy trình đăng ký shop | [ADR-001](decisions.md#adr-001-mô-hình-xuất-bản-mini-app-và-ranh-giới-pháp-lý) câu hỏi mở 1; S01, S05 |
| Q05 | Cấu hình phía server theo `merchantId` có cần Zalo thẩm định lại không; ranh giới giữa "nội dung" và "tính năng" ở đâu? | Production; cách thêm loại khối mới | ADR-001 câu 2 |
| Q06 | Thông tin nhà phát triển (Đ.5.5(a)) hiển thị theo nền tảng, theo merchant, hay cả hai? | Trang "Thông tin" của Mini App (T4, D5) | ADR-001 câu 3 |
| Q07 | "Quy chế Sàn TMĐT Zalo Mini App" và tài liệu thanh toán có ràng buộc gì cho mô hình này? | Production; thanh toán | ADR-001 câu 4; S09, S40 |
| Q09 | Tiền nạp Credit: thuế suất VAT nào (10% hay không chịu thuế), hạch toán doanh thu lúc nạp hay lúc dùng, xuất hóa đơn lúc nào? | Thu tiền thật của shop | S85. Mã đang mặc định VAT 10% đã gồm trong giá, hóa đơn lúc nhận tiền nạp; đổi bằng `PLATFORM_VAT_RATE`. Cần kế toán trả lời |
| Q10 | Nối SePay thật: tài khoản ngân hàng nào nhận tiền nạp Credit, và shop tự đăng ký SePay hay nền tảng làm hộ? | Thanh toán chuyển khoản thật, nạp Credit thật | Hiện chỉ kiểm bằng webhook giả lập ([`07-runbook.md`](07-runbook.md) mục 6) |

## 🟡 Chặn thứ tự tính năng sau thử nghiệm

| Mã | Câu hỏi | Chặn gì | Ghi chú |
|---|---|---|---|
| Q01 | Chọn ngành mũi nhọn nào: nhà xe (tận dụng PNTicket), spa/salon (đặt lịch), hay F&B? | Thứ tự trong [`09-sau-pilot.md`](09-sau-pilot.md) mục 4 | [`01-product.md`](01-product.md). Mẫu hiện có: spa, thời trang, F&B, siêu thị mini |
| Q03 | Ngân sách cho designer và nghiên cứu người dùng (thù lao phỏng vấn, tài khoản đối thủ)? | Nghiên cứu người dùng | [`01-product.md`](01-product.md) Phụ lục B |

## Đã chốt (giữ để tra)

| Mã | Kết luận | Ở đâu |
|---|---|---|
| Q02 | Hết tác dụng: thực tế đã code trước giai đoạn 0 (xác minh Zalo, nghiên cứu người dùng); phần còn lại nằm ở Q01, Q03–Q07 | [`10-ke-hoach-goc.md`](10-ke-hoach-goc.md) |
| — | Repo mới cho SaaS, không phát triển trong repo PNTicket | `../CLAUDE.md` |
| — | Thử nghiệm có quản lý tồn kho tối thiểu, làm sau (S98, 07/12) | [`09-sau-pilot.md`](09-sau-pilot.md) mục 3.1 |
| — | 1 Credit = 1.000đ, giá đã gồm VAT, Credit không hoàn thành tiền (S84, 06/12) | [`02-rules.md`](02-rules.md) BR-063, BR-064 |
