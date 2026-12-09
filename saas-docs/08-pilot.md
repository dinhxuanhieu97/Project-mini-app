# 08 — Lộ trình thử nghiệm (T1–T6)

> **Đọc file này khi:** chọn việc tiếp theo trước khi cho vài shop dùng thử, cần biết một mốc T đã xong chưa và xong đến đâu.
> **Nguồn sự thật cho:** sáu mốc T1–T6, việc phải làm và điều kiện "Xong khi" của từng mốc, việc đang chờ chủ dự án.
> **Không chứa:** việc sau thử nghiệm (xem [`09-sau-pilot.md`](09-sau-pilot.md)), kế hoạch giai đoạn 0–9 ban đầu (xem [`10-ke-hoach-goc.md`](10-ke-hoach-goc.md)), trạng thái hằng ngày và bằng chứng chi tiết (xem [`../task.md`](../task.md), [`../decision.md`](../decision.md)).

Chủ dự án chốt ngày 06/12/2026: **hóa đơn điện tử để sau** (S85); tập trung phần cơ bản để đưa lên **bản Testing của Zalo** với 3–5 shop, **chỉ dữ liệu thử**.

---

## 1. Tổng quan

| Mốc | Nội dung | Trạng thái | Chặn bởi |
|---|---|---|---|
| T1 | Mở ra Internet an toàn: giới hạn tần suất theo IP | **Xong** 06/12 | — |
| T2 | Tài khoản: quên mật khẩu, xác minh email | **Xong** 06/12 | nhà cung cấp SMTP thật (Q11) |
| T3 | Đóng gói triển khai: Docker, kiểm env, migrate, sao lưu, CSP | **Xong** 06/12 | — |
| T4 | Runtime trong Zalo | Đang làm (phần trước App ID xong) | **App ID Zalo (Q08)** |
| T5 | Chủ shop: 2FA (tùy chọn), quản lý thành viên | **Xong** 08/12 | nhà cung cấp SMTP thật (Q11) để gửi thư mời |
| T6 | Bản nháp điều khoản và chính sách dữ liệu | Bản nháp xong 08/12, **chờ duyệt** | chủ dự án / luật sư duyệt, điền chỗ `[…]` |

Thứ tự đề xuất: T6 làm được ngay; T4 làm phần bọc `zmp-sdk` trước, phần chạy thật khi có App ID.

---

## T1 — Mở ra Internet an toàn (S11, S68, S37) — Xong

**Việc phải làm**
1. Giới hạn theo IP cho đăng nhập, đăng ký, thư tài khoản, trang công khai ([`02-rules.md`](02-rules.md) BR-054).
2. Đặt `trust proxy` đúng, để khách không tự khai `X-Forwarded-For` mà lách được.
3. Portal chuyển IP trình duyệt sang API.

**Đã làm** (`saas-api/src/common/rate-limits.ts`)

| Giới hạn | Mức |
|---|---|
| Mọi `v1/public/*` (trừ webhook) | **1200** lần/phút/IP (nâng từ 600 vì CGNAT, S88) |
| Đăng nhập | 30 lần/15 phút/IP; 5 lần sai/15 phút/cặp IP + email; khóa tài khoản sau 20 lần sai |
| Đăng ký | 5 tài khoản/giờ/IP |
| Thư tài khoản | 10/giờ/IP, 3/giờ/email |
| Thử mã | 30/giờ/IP |

Vượt giới hạn trả `429` kèm `Retry-After`. `TRUST_PROXY` mặc định `loopback, uniquelocal`.

**Xong khi**
- [x] `test/rate-limits.int-spec.ts` qua (chặn cặp IP + email nhưng chủ tài khoản ở IP khác vẫn vào; tự khai `X-Forwarded-For` không lách được).
- [x] Qua Portal thật: 6 lần sai cùng IP → 5×401 rồi 429; IP khác vẫn 401.
- [x] Chạy compose trên máy: đổi `X-Forwarded-For` mỗi lần vẫn bị chặn (S86).

---

## T2 — Tài khoản (S10) — Xong

**Việc phải làm**
1. Quên và đặt lại mật khẩu qua email.
2. Xác minh email khi đăng ký; nhắc và gửi lại.

**Đã làm**
- Migration `023_account_tokens.sql`: `users.email_verified_at`, bảng `account_tokens` (chỉ lưu băm SHA-256, dùng một lần, mã mới hủy mã cũ cùng loại).
- API: `password/forgot` (luôn 202; liên kết 30 phút), `password/reset` (mở khóa, thu hồi mọi phiên, gửi thư báo), `email/verify` (liên kết 3 ngày), `email/resend`. Chi tiết route ở [`05-api.md`](05-api.md) mục 3.
- Chưa cấu hình SMTP nền tảng thì quên mật khẩu trả `503 MAIL_UNAVAILABLE`.
- Portal: `/forgot-password`, `/reset-password`, `/verify-email`, dải nhắc "Email … chưa được xác minh" có nút gửi lại ([`06-ui-web.md`](06-ui-web.md)).

**Xong khi**
- [x] `test/account.int-spec.ts` 18 test qua (dùng lại, hết hạn, sai loại, giới hạn thư, SMTP lỗi, chưa cấu hình).
- [x] Trên Browser pane với `MAIL_LOG=1`: quên mật khẩu → đặt lại → mật khẩu cũ 401, mới vào được; xác minh email làm dải nhắc biến mất.
- [ ] Gửi thư thật qua nhà cung cấp SMTP đã chọn (Q11).

---

## T3 — Đóng gói triển khai (S26, một phần 9.2) — Xong

**Việc phải làm**
1. Dockerfile cho API, Portal, Runtime.
2. Kiểm biến môi trường khi khởi động; migrate lúc triển khai.
3. Sao lưu DB hằng ngày và tự diễn tập khôi phục.
4. CSP cho Portal.

**Đã làm**
- `saas-infra/docker/{api,portal,runtime}.Dockerfile`; `saas-infra/deploy/compose.yml`: db → `migrate` → `api`; chỉ Caddy mở cổng 80/443. Cách chạy: [`../saas-infra/deploy/README.md`](../saas-infra/deploy/README.md).
- API `config-check.ts`: gom mọi lỗi env rồi dừng (khóa < 32 ký tự, trùng nhau, là giá trị mẫu; URL công khai không https). Dừng nếu role DB vượt RLS.
- Portal `instrumentation.ts` dừng nếu thiếu `API_URL`, `PUBLIC_API_URL`, `RUNTIME_URL`.
- CSP có nonce mỗi lần tải trang, `frame-ancestors 'none'`, iframe chỉ từ runtime.
- Dịch vụ `backup`: `pg_dump -Fc` + ảnh, giữ `BACKUP_KEEP_DAYS` ngày, diễn tập khôi phục vào DB tạm rồi ghi `backups/last-status`.

**Xong khi**
- [x] Typecheck và test cả 5 gói qua.
- [x] Compose chạy trên máy (tên miền `.test`): migrate áp đủ migration, api/portal healthy, CSP và HSTS có, 12/12 thẻ script đúng nonce.
- [x] Dump bị cắt cụt thì báo FAIL và DB tạm vẫn bị xóa.
- [ ] Còn lại của 9.2: log tập trung, cảnh báo 5xx, chép bản sao lưu ra máy khác (S90) — chuyển sang [`09-sau-pilot.md`](09-sau-pilot.md).

---

## T4 — Runtime trong Zalo (S16) — Đang làm

**Mục tiêu.** Mini App mở được trong Zalo bằng bản Testing, khách đăng nhập bằng Zalo.

**Việc phải làm**
1. Bọc `zmp-sdk`: nút OA, nút back của Zalo, mã shop lúc build. **Xong 08/12** trên trình duyệt ([`ui-mobile.md`](ui-mobile.md) mục 5); còn thử trên máy thật và khung an toàn (safe area) khi có App ID.
2. Màn xin đồng ý trước khi lấy SĐT, Follow OA, gửi thông báo; từ chối thì app không thoát ([ADR-001](decisions.md)).
3. Đăng nhập khách bằng Zalo (3.4), định danh `(merchant_id, zalo_user_id)`; lịch sử đơn theo tài khoản thay vì `localStorage`.
4. Deploy bản Testing (3.5) theo [`04-architecture.md`](04-architecture.md) mục 8.
5. Trang "Thông tin" hiện cả nền tảng và shop, có kênh khiếu nại (ADR-001 D5).

**Xong khi**
- [x] Test runtime qua; trên trình duyệt hành vi không đổi (08/12, runtime 42/42).
- [ ] Mở bản Testing trong Zalo trên một máy Android và một iPhone: vào bằng `?merchantId`, nút back của Zalo quay lại đúng màn, tab dưới chạy.
- [ ] Đặt một đơn và một lịch hẹn từ trong Zalo; chủ shop thấy trong Portal.
- [ ] Từ chối chia sẻ SĐT: app vẫn dùng được.

**Chặn bởi:** App ID và Zalo OA (bước 0.2, [`open-questions.md`](open-questions.md) Q08).

---

## T5 — Chủ shop: 2FA và thành viên (S15, S14) — Xong

**Việc phải làm**
1. 2FA bằng TOTP (S15). **08/12:** chủ dự án đổi thành tùy chọn, bật/tắt ở trang Cài đặt. PNTicket có sẵn TOTP, được sao chép có chọn lọc.
2. Mã dự phòng dùng một lần; tắt 2FA phải nhập lại mật khẩu.
3. Mời thành viên qua email, đổi vai trò, gỡ thành viên (S14). Không cho gỡ hay hạ vai trò **OWNER cuối cùng**.
4. Ghi nhật ký thao tác thành viên và 2FA.

**Xong khi**
- [x] Test integration (08/12 đổi): OWNER chưa bật 2FA vẫn ghi được, tắt 2FA thì đăng nhập không cần mã; mã TOTP sai, dùng lại mã cũ, mã dự phòng dùng hai lần đều bị từ chối (`two-factor.int-spec.ts`, 9 test).
- [x] Test chéo tenant: thành viên shop A không mời, sửa, gỡ được ai ở shop B; RLS chặn đọc lời mời và nhật ký shop khác (`members.int-spec.ts`, 11 test).
- [x] Gỡ hoặc hạ OWNER cuối cùng trả `409 LAST_OWNER`, kể cả hai yêu cầu song song.
- [x] Trên Portal (08/12, mã tính từ khóa thay cho ứng dụng): bật 2FA bằng ứng dụng xác thực, đăng xuất, đăng nhập lại phải nhập mã; mời một email, người nhận mở liên kết và vào đúng shop với đúng vai trò.
- [x] Ghi luật mới vào [`02-rules.md`](02-rules.md) (BR-070…BR-072), route vào [`05-api.md`](05-api.md) (mục 3, 4.9).

---

## T6 — Điều khoản và chính sách dữ liệu (9.3, S36) — Bản nháp xong, chờ duyệt

**Việc phải làm**
1. Bản nháp **Điều khoản dịch vụ** cho chủ shop: vai trò nền tảng và shop, gói và Credit, tạm ngưng, chấm dứt.
2. Bản nháp **Chính sách xử lý dữ liệu cá nhân** cho khách của shop (Nghị định 13/2023): dữ liệu gì, ai là bên kiểm soát, lưu ở đâu, bao lâu, quyền của khách.
3. Hiện liên kết hai văn bản ở trang đăng ký Portal và trang "Thông tin" của Mini App.

**Xong khi**
- [x] Hai bản nháp nằm trong repo (`saas-shared/schema/src/legal.ts`, `TERMS`, `PRIVACY`), đánh dấu **"bản nháp — chưa có giá trị pháp lý"**. Portal: `/dieu-khoan`, `/chinh-sach-du-lieu`; Mini App: trang `privacy` trong app.
- [x] Nội dung khớp dữ liệu thật trong [`03-data-model.md`](03-data-model.md) (không hứa điều mã chưa làm): chưa tự xóa, xóa theo yêu cầu làm thủ công, sao lưu 14 ngày, không lấy SĐT từ Zalo.
- [ ] Chủ dự án hoặc luật sư đã duyệt, điền các chỗ trong `[ngoặc vuông]` (tên đơn vị, địa chỉ, email hỗ trợ, nơi đặt máy chủ, thời hạn lưu, số ngày trả lời yêu cầu, hoàn tiền Credit) — **việc của chủ dự án**.

---

## 2. Cần chủ dự án

**Chủ dự án (08/12): chỉ phát hành trong Zalo** (bản Testing), không phát hành bản web trước. Ngày phát hành phụ thuộc App ID (Q08); mục tiêu khoảng 15/12. Trong lúc chờ App ID: T6, phần bọc `zmp-sdk` thật của T4, triển khai lên VPS, SMTP thật, giám sát.

**Chủ dự án (08/12):** sẽ cung cấp Q08, Q11, Q12 khi sẵn sàng phát hành. Trong lúc chờ, làm T5, T6 và phần bọc `zmp-sdk` của T4 (không cần App ID).

| Việc | Chặn | Câu hỏi |
|---|---|---|
| Đăng ký Zalo OA + Mini App, lấy App ID (bước 0.2) | T4 phần chạy thật | Q08 |
| Repo GitHub + CI (bước 0.3) | quy trình review, chạy test tự động | — |
| Chọn máy chủ thử nghiệm; bắt buộc ở VN khi có dữ liệu thật (S04) | đưa lên Internet | — |
| ~~Nhà cung cấp SMTP nền tảng (S48)~~ Xong 08/12: Brevo, tên miền `dienmaykimbien.com.vn` đã xác thực | gửi thư thật cho T2 | Q11 (phần VN còn mở) |
| Danh sách 3–5 shop thử | bắt đầu thử nghiệm | — |
| Duyệt điều khoản, chính sách | T6 | — |

## 3. Ra khỏi giai đoạn thử nghiệm khi

- [ ] T1–T6 đều xong.
- [ ] 3–5 shop dùng bản Testing ít nhất 2 tuần, không lỗi mất dữ liệu hay lộ dữ liệu chéo shop.
- [ ] Sao lưu chạy hằng ngày, `last-status` là OK, đã thử khôi phục một lần trên máy chủ thử.
- [ ] Phản hồi của shop thử đã ghi vào `../task.md` và quyết định ưu tiên trong [`09-sau-pilot.md`](09-sau-pilot.md).
