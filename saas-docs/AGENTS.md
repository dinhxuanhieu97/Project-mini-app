# saas-docs: hướng dẫn cho agent

> Giữ file này mỏng. Quy ước làm việc chung nằm ở [`../CLAUDE.md`](../CLAUDE.md): quy trình task, ba file ghi chép, báo cáo Block on me / Change / Found, commit. Luật viết mã nằm ở `../.kiro/`. File này chỉ nói cách **dùng và viết tài liệu**.

## Cách làm một task

1. Tra bảng "Việc gì đọc file nào" trong [`README.md`](README.md). Một task thường chỉ cần đọc 2–4 file.
2. Tìm việc trong file mốc ([`08-pilot.md`](08-pilot.md), [`09-sau-pilot.md`](09-sau-pilot.md)) hoặc mục `Sxx` trong `../task.md`. Làm đúng danh sách "Xong khi".
3. Tiền, trạng thái, giới hạn, quyền: theo `BR-xxx` trong [`02-rules.md`](02-rules.md). Cột và ràng buộc: theo [`03-data-model.md`](03-data-model.md). Không tự nghĩ luật hay tên cột.
4. Tài liệu mơ hồ hoặc lệch mã thì **không tự quyết**:
   - lỗi hoặc rủi ro kỹ thuật: ghi phát hiện `Sxx` vào `../task.md`;
   - việc cần chủ dự án hoặc Zalo trả lời: thêm `Qxx` vào [`open-questions.md`](open-questions.md), số tiếp theo ghi ở cuối file đó.
5. Đổi luật: sửa `02-rules.md` và ghi lý do vào `../decision.md`. Đổi hướng kiến trúc: thêm ADR mới vào cuối [`decisions.md`](decisions.md).

## Nguồn sự thật

- [`01-product.md`](01-product.md), [`02-rules.md`](02-rules.md) và [`03-data-model.md`](03-data-model.md) là **chuẩn**.
- Các file kiến trúc, API, giao diện, runbook và file mốc là **dẫn xuất**. Chỗ nào lệch ba file chuẩn thì sửa file lệch.
- Riêng `03-data-model.md` tóm tắt migration. **Migration là gốc**: bảng trong `03` lệch migration thì sửa `03`.
- Mã đang chạy lệch luật trong `02` thì ghi `Sxx`. Chủ dự án chọn sửa mã hay sửa luật.

## Fact chống đoán sai

1. **Một PostgreSQL, tách shop bằng RLS** (BR-050).
   - Mọi bảng của shop có `merchant_id` và policy `merchant_isolation`.
   - API chạy bằng role `saas_app` (NOSUPERUSER, NOBYPASSRLS). Mọi truy vấn của shop đi qua `DbService.withMerchant(merchantId, …)`, hàm này đặt `app.merchant_id` trong transaction.
   - API **dừng khởi động** nếu role DB là superuser hoặc có BYPASSRLS.
   - Đụng dữ liệu thì phải có test chéo tenant (`../.kiro/test_rules.md`).
2. **Một Mini App chung cho mọi shop** (ADR-001, mô hình B).
   - Runtime đọc `merchantId` từ query, gọi `GET /v1/public/miniapp-launch` để lấy giao diện đã xuất bản.
   - Đổi giao diện **không** cần build lại app. Thêm loại khối mới **phải** build runtime mới (ADR-001 D2).
3. **Tiền là số nguyên VND** (`bigint` trong DB, `int` trong Zod). Credit cũng là số nguyên, **1 Credit = 1.000đ** (hàm `credit_vnd()`, BR-063). Không dùng số thực cho tiền.
4. **Giá do máy chủ tính.** Khách gửi `expectedTotal`; lệch thì trả `409 PRICE_CHANGED` (BR-010).
5. **Thông tin bí mật không bao giờ trả về Client.**
   - Mật khẩu: băm scrypt.
   - Refresh token, mã đặt lại mật khẩu, khóa webhook: lưu dạng băm.
   - Mật khẩu SMTP của shop: mã hóa bằng `SECRET_KEY`.
   - Token đăng nhập của Portal nằm trong cookie HttpOnly. Trình duyệt không cầm token (BR-004).
6. **Sổ cái Credit và lịch sử hóa đơn chỉ ghi thêm.** Có trigger chặn UPDATE và DELETE, kể cả với quyền quản trị. Mọi thay đổi số dư đi qua hàm SECURITY DEFINER, không đi qua câu lệnh INSERT thẳng (BR-063).
7. **Mã truy vết** (`BR`, `ADR`, `S`, `T`) không bao giờ xóa, không dùng lại số. Luật bị bỏ thì ghi "Bỏ — <lý do>, <ngày>".
   - Riêng `Q` là mã tạm: trả lời xong thì viết kết luận vào file chuẩn, rồi xóa dòng câu hỏi. Số `Q` vẫn không dùng lại.
8. **ADR đã chấp nhận thì không sửa nội dung.** Đổi ý thì thêm ADR mới.
9. **Không đụng dữ liệu thật:**
   - Không dùng DB production để kiểm thử.
   - Không sửa shop "Nắng Spa" của chủ dự án.
   - Shop demo "Luna Spa" là dữ liệu thử, được phép dùng.
   - Không đụng container PNTicket trên VPS dùng chung.

## Quy ước viết tài liệu

- **Mỗi sự thật một chỗ** (bảng trong [`README.md`](README.md)). Chỗ khác chỉ trích mã hoặc đặt link.
- Đầu mỗi file có khối trích dẫn gồm ba dòng: **Đọc file này khi**, **Nguồn sự thật cho**, **Không chứa**.
- Viết để agent làm theo được: câu khẳng định, có số cụ thể, có danh sách "Xong khi".
- Bảng sinh từ mã (route trong `05`, bảng và cột trong `03`) phải **sinh lại** khi mã đổi, không sửa tay từng dòng. Ghi ngày sinh ở đầu mục.
- Viết tiếng Việt có dấu, giữ thuật ngữ tiếng Anh.
- Trạng thái: 🔴 chưa làm · 🟡 đang làm / đề xuất · 🟢 xong. Không thêm emoji trang trí.
- Ví dụ chỉ dùng dữ liệu giả: `Luna Spa`, `chu@example.com`, `0900000000`, mã đơn `DH-7K3D2Q`. Không ghi tên người thật, mật khẩu hay khóa.
