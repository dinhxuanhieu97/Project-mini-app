# 09 — Sau thử nghiệm: lên Production và mở rộng

> **Đọc file này khi:** T1–T6 sắp xong, cần biết còn gì trước khi nhận shop thật và dữ liệu thật; chọn tính năng tiếp theo sau thử nghiệm.
> **Nguồn sự thật cho:** điều kiện lên Production (giai đoạn 9 còn lại), nợ kỹ thuật đã biết, việc đã chốt nhưng chưa xếp lịch, thứ tự tính năng sau ra mắt.
> **Không chứa:** sáu mốc thử nghiệm (xem [`08-pilot.md`](08-pilot.md)), kế hoạch giai đoạn 0–9 gốc (xem [`10-ke-hoach-goc.md`](10-ke-hoach-goc.md)), câu hỏi chờ trả lời (xem [`open-questions.md`](open-questions.md)).

Thứ tự trong file này là **tạm thời**; chốt lại sau khi có phản hồi của các shop thử nghiệm.

---

## 1. Trước khi nhận dữ liệu thật (bắt buộc)

Thử nghiệm chỉ dùng dữ liệu thử. Có khách thật, đơn thật, tiền thật thì **từng mục dưới đây phải xong**.

| # | Việc | Vì sao bắt buộc | Mã | Xong khi |
|---|---|---|---|---|
| P1 | Chuyển hạ tầng (DB, ảnh, máy chủ, thư) sang nhà cung cấp **tại Việt Nam** | Zalo yêu cầu xử lý và lưu dữ liệu Mini App trong lãnh thổ VN | S04, 9.3c, ADR-001 D4 | Mọi dịch vụ chứa dữ liệu khách nằm ở VN; `MEDIA_DIR`/kho ảnh và SMTP cũng vậy |
| P2 | Hỏi Zalo 4 câu hỏi mở của ADR-001 | Mô hình "một app chung, nhiều shop" chưa được xác nhận | S01, S05, Q04–Q07 | Zalo trả lời **bằng văn bản** |
| P3 | Tuân thủ ADR-001 D5 | Điều kiện để Zalo duyệt bản Production | 9.3b | Có test cho từng mục ở bảng 1.1 |
| P4 | Điều khoản và chính sách đã được luật sư duyệt | Nghị định 13/2023 | T6, 9.3, S36 | Văn bản chính thức thay bản nháp |
| P5 | Kế toán xác nhận thuế và hóa đơn cho tiền nạp Credit | 021 đang mặc định VAT 10% đã gồm trong giá | S85 | Kế toán xác nhận; chỉnh `PLATFORM_VAT_RATE` nếu cần |
| P6 | SePay thật cho tài khoản nền tảng và shop | Đang giả lập bằng `curl` | Q10 | Một giao dịch thật khớp đúng đơn và đúng mã nạp |
| P7 | Sao lưu ra máy khác | Bản sao đang nằm cùng máy chủ với DB | S90 | Bản sao hằng ngày ở nơi khác (tại VN), đã thử khôi phục từ đó |
| P8 | Rà soát bảo mật, test tải `miniapp-launch` | | 9.1 | Không còn lỗi mức Cao |
| P9 | Giám sát: log tập trung, cảnh báo 5xx | Phần còn lại của 9.2 | 9.2 | Có cảnh báo khi API trả 5xx liên tục; đã thử bắn cảnh báo |
| P10 | Nộp Zalo duyệt bản Production | | 9.4 | Zalo duyệt; 3 shop có đơn thật |

### 1.1 ADR-001 D5 — từng mục phải có test

- [ ] Màn xin đồng ý trước khi lấy SĐT, Follow OA, gửi thông báo; từ chối thì app không thoát.
- [ ] Trang thông tin hiện cả nền tảng (nhà phát triển) và shop (Q06).
- [ ] Kênh khiếu nại theo shop; phản hồi trong 3 hoặc 7 ngày làm việc.
- [ ] Xóa dữ liệu của một shop trong 24 giờ khi có yêu cầu.
- [ ] Kiểm duyệt ngành có điều kiện khi shop đăng ký.
- [ ] Nhật ký thao tác giữ ít nhất 12 tháng.

---

## 2. Nợ kỹ thuật đã biết

| Mã | Vấn đề | Khi nào phải xử lý | Hướng xử lý |
|---|---|---|---|
| S24 | Khóa làm mới token của Portal nằm trong bộ nhớ, chỉ đúng khi chạy **một** tiến trình Portal | trước khi chạy nhiều bản Portal | `RedisLock` (giao diện `RefreshLock` đã có, đang ném lỗi "chưa implement"); nối `REFRESH_LOCK_BACKEND` trong `server.ts` |
| — | Bộ đếm giới hạn tần suất (BR-054) nằm trong bộ nhớ API | trước khi chạy nhiều bản API | chuyển sang Redis cùng S24 |
| S88 | Giới hạn theo IP có thể chặn nhầm khách 4G dùng chung IP (CGNAT); trang công khai đã nâng lên 1200/phút | trong thử nghiệm | theo dõi số lần trả 429; chuyển sang giới hạn theo khách Zalo khi có đăng nhập (T4) |
| S100 | Cầu nối Zalo chưa đủ: `followOA()` thiếu mã OA, chưa có chỗ lưu mã OA của shop, chưa rõ `window.zmp` | cùng T4 | thêm mã OA vào hồ sơ cửa hàng, dùng API `zmp-sdk` theo tài liệu Zalo, thử máy thật |
| S103 (phần còn lại) | Chưa có `openapi.yaml`; phản hồi chưa theo `{data}` / Problem Details | khi mở API cho bên thứ ba | ADR-002 ghi là lệch có chủ đích; xem [`decisions.md`](decisions.md) |
| S09 | Chưa đọc hết Quy chế Sàn TMĐT Zalo Mini App, tài liệu thanh toán và API (SĐT, ZNS) | trước T4 bước 3.4 | đọc rồi ghi kết luận vào ADR-001 |

## 3. Đã chốt, chưa xếp lịch

### 3.1 Tồn kho tối thiểu (S98)

Chủ dự án chốt ngày 07/12: thử nghiệm **có** quản lý tồn kho ở mức tối thiểu, nhưng **làm sau**. Hiện chưa có số tồn ở schema, API hay Mini App, nên nhãn "Hết hàng" không bao giờ hiện thật.

**Việc phải làm**
1. Thêm `stock` vào sản phẩm và biến thể (`@saas/schema`, migration mới).
2. Ô nhập số tồn trong form sản phẩm ở Portal.
3. Trừ tồn khi đặt, hoàn tồn khi hủy, trong cùng giao dịch với đơn.
4. Chặn đặt khi tồn 0; Mini App hiện "Hết hàng".
5. Cảnh báo sắp hết trên Portal.

**Xong khi**
- [ ] Test integration: hai khách cùng đặt món còn 1 → chỉ một đơn thành công.
- [ ] Hủy đơn trả lại đúng số tồn; test chéo tenant.
- [ ] Ghi luật vào [`02-rules.md`](02-rules.md), bảng vào [`03-data-model.md`](03-data-model.md).

### 3.2 Hóa đơn điện tử tự động (S85)

Đang xuất hóa đơn tay trên phần mềm hóa đơn rồi ghi số vào hệ thống ([`02-rules.md`](02-rules.md) BR-064). Tích hợp tự động để sau, khi đã có kế toán xác nhận (P5).

### 3.3 Thông báo qua Zalo (S49, S54)

Báo đơn mới cho chủ shop qua OA/ZNS, nhắc lịch hẹn cho khách. Cần App ID (Q08) và đọc phí ZNS (S09).

## 4. Tính năng sau ra mắt

Thứ tự tạm thời, chốt lại sau nghiên cứu người dùng ([`01-product.md`](01-product.md) Phụ lục B):

| Thứ tự | Tính năng | Ghi chú |
|---|---|---|
| 1 | Loyalty: điểm, hạng, đổi quà | cần đăng nhập khách (T4) |
| 2 | ZNS tự động | có phí theo tin, cần OA |
| 3 | ZaloPay | thêm cách thanh toán ngoài chuyển khoản và COD |
| 4 | MiniGame | |
| 5 | Affiliate | |
| 6 | App Zalo riêng cho từng shop | ngược với mô hình một app chung (ADR-001 D1), cân nhắc khi shop đủ lớn |
| 7 | Website và tên miền riêng | |
| 8 | MoMo, TikTok Minis | nền tảng khác Zalo |

Khi một tính năng vào kế hoạch: viết kế hoạch vào `../proposal.md`, thêm mục vào `../task.md`, rồi mới code.
