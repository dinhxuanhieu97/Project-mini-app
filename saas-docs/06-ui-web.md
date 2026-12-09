# 06 — Giao diện web: Portal

> **Đọc file này khi:** làm hoặc sửa một màn hình Portal (chủ shop, nhân viên, quản trị nền tảng), thêm mục menu, đổi khung chung.
> **Nguồn sự thật cho:** bản đồ màn hình, khung chung, việc chính và thành phần của từng màn, ai thấy gì, trạng thái chung (rỗng, khóa, chưa xác minh).
> **Không chứa:** luật viết giao diện (token CSS, icon, chọn ảnh, form từ schema — xem `../.kiro/design_rules.md`), luật nghiệp vụ (xem [`02-rules.md`](02-rules.md)), payload (xem [`05-api.md`](05-api.md)), Mini App của khách (xem [`ui-mobile.md`](ui-mobile.md)).

Khớp mã `../saas-portal` ngày 08/12/2026 (sau S128): 25 `page.tsx`, 14 feature. Thêm màn mới thì sửa bảng mục 1 trước.

---

## 1. Bản đồ màn hình

Trang ở `saas-portal/app/(admin)/<route>/page.tsx` (sau đăng nhập) hoặc `saas-portal/app/<route>/page.tsx` (công khai) **chỉ ghép**; màn hình nằm ở `saas-portal/features/<feature>/components/`. Menu trái ở `saas-portal/components/layout/Shell.tsx`.

| Route | Menu | Màn (component) | Việc chính | Ai sửa được |
|---|---|---|---|---|
| `/` | Tổng quan | `overview/Overview` + `setup/SetupGuide` | các bước bắt đầu, xem trước, Xuất bản, màu cơ bản | OWNER, ADMIN |
| `/orders` | Đơn hàng | `orders/Orders` | lọc theo trạng thái, đổi trạng thái, nhãn thanh toán | mọi vai trò |
| `/bookings` | Lịch hẹn | `bookings/Bookings`, `AddBooking`, `RescheduleBooking` | danh sách lịch, thêm lịch, đổi giờ, đổi trạng thái; cài đặt đặt lịch | mọi vai trò; cài đặt: OWNER, ADMIN |
| `/payments` | Thanh toán | `payments/Payments` | tài khoản nhận tiền, khóa webhook SePay, tiền về gần đây | tài khoản, khóa: OWNER |
| `/alerts` | Thông báo | `alerts/Alerts` | báo trên Portal, cài email SMTP, gửi thư thử | OWNER (ADMIN chỉ xem) |
| `/builder` | Giao diện | `builder/Builder` | khối trang chủ, màu sắc, điều hướng, xem trước, lịch sử phiên bản | OWNER, ADMIN |
| `/content/:kind` | Sản phẩm, Danh mục, Banner, Dịch vụ, Ưu đãi, Tin tức, Chi nhánh | `content/ContentManager` (+ `ProductCsv`, `ProductVariants`) | danh sách + form, ảnh, biến thể, CSV | OWNER, ADMIN |
| `/profile` | Thông tin cửa hàng | `profile/ShopProfile` | logo, giới thiệu, số điện thoại, giờ mở cửa, mã Zalo OA | OWNER, ADMIN |
| `/usage` | Tài nguyên | `entitlements/Usage` | hạn mức gói, đã dùng, tiện ích còn hạn | chỉ xem |
| `/addons` | Kho tiện ích | `entitlements/Addons` | mua tiện ích bằng Credit | OWNER, ADMIN |
| `/wallet` | Ví Credit | `wallet/Wallet` + `BillingSection` | số dư, nạp, lịch sử, thông tin xuất hóa đơn, hóa đơn | OWNER, ADMIN |
| `/members` | Thành viên | `members/Members` | mời thành viên, đổi vai trò, gỡ, thu hồi lời mời, nhật ký bảo mật | OWNER; ADMIN mời và gỡ STAFF; STAFF chỉ thấy câu báo và nút rời cửa hàng |
| `/account` | Cài đặt (nhóm Tài khoản & gói; menu tài khoản trên topbar) | `auth/TwoFactorSettings` | công tắc bật/tắt xác thực 2 lớp, tạo lại mã khôi phục | chính tài khoản đó |
| `/mau`, `/mau/:slug`, `/mau/:slug/tao` | Kho mẫu | `templates/Gallery`, `TemplatePhone`, `CreateShop` | xem mẫu, lọc theo ngành, tạo shop từ mẫu | **không cần đăng nhập** |
| `/customers`, `/loyalty`, `/affiliate`, `/feedback`, `/warranty`, `/survey`, `/queue`, `/minichat`, `/minigame`, `/domain` | Sắp ra mắt (10 mục) | `coming-soon/ComingSoon` (danh mục ở `coming-soon/lib/catalog.ts`) | banner **Đang phát triển**, mô tả và 3 việc dự kiến; theo các trang và tiện ích của builder.miniapp.vn mà Portal chưa làm (S133) | chỉ xem |
| `/platform/topups` | Quản trị › Nạp tiền | `platform/PlatformTopups` | xử lý tiền nạp không khớp | quản trị nền tảng |
| `/platform/invoices` | Quản trị › Hóa đơn | `platform/PlatformInvoices` | ghi số, thay thế, điều chỉnh hóa đơn | quản trị nền tảng |
| `/login` | — | trang trong `app/login` | đăng nhập, đăng ký | — |
| `/forgot-password`, `/reset-password`, `/verify-email` | — | trang trong `app/*` | quên mật khẩu, đặt lại, xác minh email | — |
| `/dieu-khoan`, `/chinh-sach-du-lieu` | — | `components/ui/LegalPage` | Điều khoản dịch vụ, Chính sách dữ liệu (bản nháp, nội dung từ `@saas/schema` `legal.ts`); 3 form đăng ký có câu "Bằng việc đăng ký…" trỏ tới đây (T6) | **không cần đăng nhập** |
| `/invite?token=…` | — | `members/InviteAccept` | xem lời mời, nhận bằng tài khoản đang đăng nhập, đăng nhập hoặc đăng ký để nhận | — |

Ngoài khung Shell (nằm ngoài `app/(admin)`): `/login`, `/forgot-password`, `/reset-password`, `/verify-email`, `/invite`, `/dieu-khoan`, `/chinh-sach-du-lieu`, `/mau/*`.

---

Trang chưa làm xong vẫn có mặt trong menu và hiện banner "Đang phát triển" (nhóm **Sắp ra mắt**), để bản phát hành đủ bộ trang của mẫu. Làm xong trang nào thì đổi thành `app/(admin)/<route>/page.tsx`, bỏ khỏi `COMING_SOON` và chuyển dòng sang bảng trên. Trang đang làm dở mà chưa dùng được cũng dùng `ComingSoon`, không để trang trống hoặc nút chết.

## 2. Khung chung (Shell)

`saas-portal/app/(admin)/layout.tsx` bọc `Shell` **một lần** cho mọi trang quản trị (S128): chuyển trang không dựng lại khung, không tải lại tài khoản, API lỗi giữa chừng thì khung vẫn còn và từng trang tự báo lỗi. Bố cục theo Dashboard-admin PNTicket, màu sáng của Portal (S126).

**Thanh bên trái (từ 1024px)**, kính nổi cách mép 16px, rộng 260px, thu gọn còn 84px (nút tròn trên mép phải hoặc phím `[`; nhớ trong `localStorage` khóa `portal-nav-collapsed`). Từ trên xuống:
1. Dấu chữ cái + tên cửa hàng đang chọn + "Mini App Portal" (bấm về Tổng quan).
2. Menu theo nhóm như mục 1: Tổng quan; Bán hàng; Nội dung; Giao diện; Cửa hàng; Sắp ra mắt; Tài khoản & gói (có Cài đặt). Quản trị nền tảng thấy thêm nhóm **Quản trị** (Nạp tiền, Hóa đơn).
3. Số đếm cạnh menu (thu gọn thì thành chấm):
   - **Đơn hàng**: số đơn chờ xác nhận;
   - **Lịch hẹn**: số lịch chờ xác nhận;
   - **Quản trị › Hóa đơn**: số hóa đơn chờ ghi số, kèm số quá 1 ngày.
   Tiêu đề tab trình duyệt hiện tổng đơn + lịch chờ. Thu gọn thì rê chuột hiện nhãn nổi bên phải.
4. Hàng tài khoản (avatar, tên, vai trò, mũi tên; S132). Bấm mở menu nổi phía trên (gọn như menu ChatGPT, nội dung dùng chung với menu avatar ở topbar qua `AccountMenuBody`): avatar, tên, email · vai trò; **Ví Credit** và **Thông tin cửa hàng** (chỉ OWNER, ADMIN); **Tài nguyên**; **Cài đặt**; **Trợ giúp** (rê chuột hoặc bấm thì bung popup phụ bên cạnh: sang phải ở thanh bên, sang trái ở menu avatar topbar; Điều khoản dịch vụ, Chính sách dữ liệu; cảm ứng và màn dưới 640px thì bung xuống ngay trong menu); **Đăng xuất** (đỏ). Thu gọn thì chỉ còn avatar, menu mở sang phải; ngăn trượt mở lên trên như bản rộng. Esc, bấm ngoài hoặc đổi trang thì đóng (Esc trả focus về hàng).

**Topbar** (kính, dính khi cuộn): "Nhóm › Trang" và ngày giờ Việt Nam; bên phải nút chọn **Cửa hàng** (menu tự dựng theo mục 2.2; đổi shop thì lưu `localStorage` `portal.shop` và nạp lại dữ liệu của shop mới; tài khoản chỉ có một shop thì hiện tên tĩnh, không có menu) và menu tài khoản (cùng nội dung với chân thanh bên).

**Dưới 1024px:** ẩn thanh bên; topbar có nút mở menu dạng ngăn trượt; thanh điều hướng dưới: Tổng quan, Đơn hàng, Lịch hẹn, Giao diện, Thêm (mở ngăn trượt; chấm đỏ khi mục khác có việc chờ).

Cuối nội dung: "tên cửa hàng · Giờ Việt Nam (UTC+7)".

**Dải báo phía trên nội dung (theo thứ tự):**

| Khi | Hiện |
|---|---|
| Vừa làm xong một việc ở trang trước | câu báo một lần (`portal.flash`) |
| Chưa xác minh email | dải vàng, nút **Gửi lại thư xác minh** (BR-006) |
| Gói sắp hết hạn hoặc đã hết hạn | dải nhắc; đã hết hạn thì báo khóa sửa (BR-062) |
| Vai trò STAFF | "Vai trò STAFF xử lý được đơn hàng; các phần khác chỉ xem." |
| Có đơn hoặc lịch mới khi đang mở Portal | `ArrivalBanner` + âm báo / thông báo trình duyệt nếu đã cho phép (BR-015) |

**Quyền sửa trong màn** lấy từ `useShop()`:
- `canEdit` = không phải STAFF **và** gói chưa hết hạn **và** không phải chủ shop chưa bật 2FA. Sai thì mọi nút sửa giao diện, nội dung, ảnh bị tắt, có giải thích.
- `isManager` = OWNER hoặc ADMIN, kể cả khi gói đã hết hạn (vẫn vào được ví, tiện ích để gia hạn).

**Rời trang khi đang gõ dở:** mọi liên kết trong Portal (menu, thông báo, các bước bắt đầu) và đổi shop đều hỏi trước khi bỏ phần chưa lưu (`useUnsaved`, `dirty.ts`).

### 2.1 Trạng thái chung

| Tình huống | Hiển thị |
|---|---|
| Đang tải | "Đang tải…" hoặc khung giữ chỗ trong vùng nội dung; khung Shell chỉ hiện "Đang tải…" toàn màn ở lần mở đầu |
| Lỗi API | hộp lỗi hiện `message` của API; lỗi tải cả trang dùng `LoadError` (hộp lỗi + **Thử lại**); không tải được tài khoản ở lần mở đầu thì màn lỗi toàn trang có **Thử lại** |
| Lỗi validate | lỗi dưới đúng ô, lấy từ `issues[].path` (`lib/issues.ts`) |
| Danh sách rỗng | câu nói đây là gì, vì sao rỗng, nút tạo đầu tiên (nếu được sửa) |
| `401` hết phiên | BFF tự làm mới; không làm mới được thì về `/login` |
| `402 PLAN_EXPIRED` | báo gói hết hạn, liên kết tới Ví Credit |
| `403 EMAIL_NOT_VERIFIED` | báo cần xác minh, nút gửi lại thư |

### 2.2 Menu chọn và lớp nổi (S130)

Popup `<select>` gốc do trình duyệt hoặc hệ điều hành vẽ. Trong trình duyệt nhúng và WebView (Zalo, Electron), popup này lệch chỗ hoặc vẽ lỗi, trông khác hẳn Portal, và không hiện được dòng phụ. Bấm chọn cửa hàng trên topbar từng bật đúng popup lỗi này.

| Luật | Cụ thể |
|---|---|
| Không dùng `<select>` gốc trong khung (topbar, thanh bên, ngăn trượt) và cho control đổi ngữ cảnh (cửa hàng, ...) | Dùng nút + menu tự dựng như **Cửa hàng** và menu tài khoản trong `Shell.tsx`: `aria-haspopup`, `aria-expanded`; danh sách `role="listbox"` / `role="option"` có `aria-selected` |
| Có một lựa chọn | Hiện chữ tĩnh, không có nút mở menu |
| Tên trùng nhau | Mỗi dòng có dòng phụ phân biệt (vai trò, 4 ký tự cuối mã); dòng đang chọn có dấu ✓ và nền nhạt |
| Bàn phím | Mở bằng bấm, Enter hoặc ↓; ↑/↓ di chuyển, Enter/Space chọn, Esc đóng rồi trả focus về nút; bấm ra ngoài thì đóng |
| Lớp nổi | Viền `--line`, bo 16px, `--overlay-shadow`, mở 140ms (`menu-in`, tắt khi `prefers-reduced-motion`); không tràn khỏi màn hình ở 375px; danh sách dài thì cuộn trong menu (tối đa 360px) |
| Đổi lựa chọn có thể mất phần chưa lưu | Gọi `confirmLeave()` trước khi đổi |

Ô chọn trong form (bộ lọc, trường dữ liệu) tạm vẫn dùng `<select>` có style của Portal; khi thay thì theo cùng luật trên.

---

## 3. Đăng nhập và tài khoản

### 3.1 `/login`
- Hai chế độ **Đăng nhập** và **Đăng ký**. Đăng ký nhận `email`, `password` (10–128), `name`, `shopName`; đến từ Kho mẫu thì mang theo `templateSlug`.
- Tài khoản đã bật 2FA: nhập đúng mật khẩu thì hiện thêm ô **Mã 6 số trong ứng dụng xác thực** (nhận cả mã khôi phục), bấm đăng nhập lần nữa (BR-070).
- Sai thông tin: một câu chung "Email hoặc mật khẩu không đúng…" (không nói tài khoản có tồn tại hay đang bị khóa, BR-003).
- Liên kết **Quên mật khẩu**.

### 3.2 `/forgot-password`, `/reset-password`, `/verify-email`
- Quên mật khẩu: nhập email → luôn báo "nếu email có tài khoản, thư đã được gửi".
- Đặt lại: mở từ link trong thư (30 phút), nhập mật khẩu mới; xong thì mọi phiên cũ bị đăng xuất (BR-007).
- Xác minh: mở từ link (3 ngày), báo đã xác minh hoặc link hết hạn kèm nút gửi lại (BR-006).

### 3.3 `/account` — Cài đặt
- Thẻ **Xác thực 2 lớp khi đăng nhập** có công tắc (`role="switch"`), tùy chọn cho mọi vai trò (BR-070).
- Bật công tắc → hiện mã QR và khóa để nhập tay → nhập mã 6 số → hiện **8 mã khôi phục** một lần, kèm lời dặn lưu lại. Gạt lại khi chưa xác nhận thì hủy.
- Tắt công tắc → hỏi mật khẩu và mã (TOTP hoặc mã khôi phục); xác nhận xong, đăng nhập chỉ cần mật khẩu. Đang bật thì có thêm **Tạo mã dự phòng mới** (cũng cần mật khẩu và mã).
- Bật xong thì các thiết bị khác bị đăng xuất (BR-070).

### 3.4 `/invite` — nhận lời mời
- Mở từ link trong thư. Trang đọc `token` rồi xóa nó khỏi thanh địa chỉ, sau đó hiện tên shop, email được mời và vai trò.
- Đang đăng nhập đúng email: nút **Nhận lời mời**. Sai email: báo đăng xuất rồi đăng nhập bằng email được mời.
- Chưa đăng nhập: email đã có tài khoản thì hiện form đăng nhập (có bước mã 2FA nếu cần); chưa có thì hiện form đăng ký không cần tên shop.
- Nhận xong thì chuyển vào Portal với shop vừa vào (BR-071).

### 3.5 `/members` — thành viên
- **Mời thành viên**: email và vai trò; ADMIN chỉ thấy vai trò STAFF. Mỗi vai trò có một dòng giải thích.
- **Đang tham gia**: tên, email, vai trò, cột Xác thực 2 lớp (Đã bật / Chưa bật). OWNER đổi vai trò ngay trong bảng. Nút **Gỡ** chỉ hiện khi người xem được gỡ người đó; dòng của mình là **Rời cửa hàng**.
- **Lời mời đang chờ**: email, vai trò, hạn; nút **Hủy lời mời**.
- **Nhật ký**: 50 thao tác gần nhất về thành viên và 2FA (BR-072).
- STAFF không xem được danh sách; màn chỉ có câu báo và khối **Rời cửa hàng**. Rời xong thì về `/`. Tài khoản không còn shop nào thấy câu báo kèm liên kết **Tạo cửa hàng từ Kho mẫu**.

---

## 4. Tổng quan — `/`

1. **Các bước bắt đầu** (`SetupGuide`, OWNER/ADMIN): thanh tiến độ các bước bắt buộc (nội dung, đặt lịch, xuất bản) và các bước tùy chọn (tài khoản ngân hàng, email); mỗi bước có liên kết tới màn làm. Nút **Ẩn các bước bắt đầu**, lưu theo shop (BR-041).
2. **Xem trước Mini App**: khung điện thoại, chuyển **Bản đang chạy** / **Bản nháp**, nút **Tải lại**.
3. **Xuất bản**: nút **Xuất bản bản nháp**; cảnh báo trước khi xuất bản nếu thiếu thứ khách sẽ thấy rỗng (`PublishWarning`).
4. **Giao diện cơ bản**: màu thương hiệu, tên, khẩu hiệu → **Lưu nháp** hoặc **Lưu và xuất bản**. Chọn màu xong phải bấm **OK** (BR-030).
5. **Ảnh mẫu mới** (`SampleImages`): khi shop tạo từ mẫu còn ảnh mẫu cũ, nút **Cập nhật ảnh mẫu** (BR-042).

---

## 5. Đơn hàng — `/orders`

- Lọc: **Tất cả**, Chờ xác nhận, Đã xác nhận, Đang giao, Hoàn thành, Đã hủy. Nút **Tải lại**; cuối danh sách **Xem đơn cũ hơn** (con trỏ `before`).
- Mỗi đơn: mã `DH-…`, giờ đặt, khách (tên, SĐT, địa chỉ), dòng hàng (tên, biến thể, số lượng, giá), tổng, ghi chú, cách trả tiền, **nhãn thanh toán** (đơn COD chưa nhận tiền hiện "Trả khi nhận"; đơn chuyển khoản hiện trạng thái tiền, trả thiếu kèm số đã nhận, BR-017).
- Nút đổi trạng thái chỉ hiện các bước hợp lệ theo BR-011. Đổi bị `409 INVALID_TRANSITION` thì nạp lại đơn.

## 6. Lịch hẹn — `/bookings`

- Bốn bộ lọc: **Đang chờ** (mới + đã xác nhận), **Hoàn thành**, **Khách không đến**, **Đã hủy**. Mỗi lịch: mã `LH-…`, giờ, dịch vụ, nhân viên, khách, nguồn (online / shop thêm).
- **Thêm lịch** (`AddBooking`): chọn dịch vụ, ngày, giờ trống, nhân viên (tùy chọn), tên khách, SĐT (không bắt buộc) → **Lưu lịch** (BR-022).
- **Đổi giờ** (`RescheduleBooking`): chọn ngày, giờ, nhân viên mới → **Lưu giờ mới** / **Giữ nguyên**. Lịch vừa bị người khác đổi thì báo và nạp lại (BR-023).
- Đổi trạng thái theo BR-027; **Xong** và **Vắng** chỉ bấm được sau giờ hẹn (`TOO_EARLY`).
- **Cài đặt đặt lịch** (OWNER, ADMIN): bật/tắt, ngày mở cửa, giờ mở, đóng, bước giờ, đặt trước tối thiểu, số ngày tối đa, sức chứa, nhắc trước, danh sách nhân viên (chỉ tắt, không xóa) → **Lưu cài đặt đặt lịch** (BR-020).

## 7. Thanh toán — `/payments`

1. **Tài khoản nhận tiền** (OWNER sửa): ngân hàng, số tài khoản, tên chủ tài khoản, **mật khẩu đăng nhập** để xác nhận → **Lưu tài khoản** (BR-005).
2. **Kết nối SePay để đơn tự chuyển "Đã thanh toán"**: hướng dẫn từng bước, địa chỉ webhook của shop, nút **Tạo khóa webhook mới**. Khóa hiện **một lần**, kèm cảnh báo tạo mới thì khóa cũ hết dùng.
3. **Tiền về gần đây**: giao dịch SePay báo, đơn đã khớp hoặc lý do cần xem (`UNMATCHED`, `AMBIGUOUS`, `OVERPAID`, `ORDER_CLOSED`, `OTHER_ACCOUNT`, BR-013). Nút **Tải lại**.

## 8. Thông báo — `/alerts`

1. **Trên Portal đang mở**: bật âm báo, xin quyền thông báo trình duyệt (lưu trên máy, BR-015).
2. **Qua email, cả khi không mở Portal** (OWNER sửa): SMTP (máy chủ, cổng 465/587, tài khoản, mật khẩu — bỏ trống để giữ mật khẩu cũ), tên người gửi, 1–5 email nhận, loại thư (đơn mới, đã trả, lịch hẹn) → **Lưu cài đặt email**; nút **Gửi thư thử** báo đã gửi tới những địa chỉ nào. Hiện lần gửi gần nhất và lỗi gần nhất (BR-016).

## 9. Giao diện — `/builder`

- **Thanh trên:** trạng thái nháp, **Hoàn tác** (Ctrl/Cmd+Z), **Làm lại** (Ctrl/Cmd+Shift+Z), **Bỏ thay đổi**, **Lưu nháp**, **Xuất bản**.
- **Cột trái:** danh sách khối của trang chủ (`BlockList`), kéo để sắp xếp (dnd-kit), xóa; **+ Thêm khối** mở hộp chọn có ô **Tìm loại khối** (`BlockPicker`). Tối đa 50 khối mỗi trang.
- **Giữa:** khung điện thoại (`PhonePreview`) dựng bằng `@saas/blocks` với dữ liệu thật của shop; bấm khối để chọn. QR xem thử trên điện thoại dùng mã 30 phút (BR-036).
- **Cột phải:** thuộc tính khối đang chọn (`BlockEditor`), form sinh từ schema Zod (`lib/schema-form.ts`); chọn ảnh qua thư viện ảnh.
- **Cài đặt chung** (`Settings`): màu thương hiệu, màu chữ, màu nền, màu nền thẻ, màu phía trên/dưới; thanh điều hướng 2–5 tab; tính năng đi kèm.
- **Lịch sử** (`History`): các phiên bản đã xuất bản, rollback về một bản (có hỏi lại) (BR-037).
- **Xuất bản** (`PublishConfirm`): hộp "Xuất bản phiên bản" nói rõ khách sẽ thấy gì; **Quay lại** để hủy.
- Lưu bị `409 REVISION_CONFLICT`: báo có người vừa lưu, cho chọn nạp bản mới.
- Kéo thả kiểm bằng tay (tự động chưa kích được, S29).

## 10. Nội dung — `/content/:kind`

- Một màn dùng chung cho 7 loại (`ContentManager`): danh sách theo `sortOrder`, bật/tắt hiện, sửa, xóa (**Xác nhận xóa**).
- Form theo loại: tiêu đề, trường riêng (`data`), **Ảnh** và **Ảnh thêm** (sản phẩm ≤ 5), danh mục cha (danh mục ≤ 2 cấp; sản phẩm thuộc danh mục).
- Sản phẩm: **biến thể** (`ProductVariants`, ≤ 20), **Xuất CSV**, **Nhập CSV** (`ProductCsv`): chọn file → xem lỗi từng dòng → ghi thật khi không còn lỗi (BR-038).
- Xóa danh mục còn con → báo `CATEGORY_IN_USE` (BR-039). Vượt hạn mức gói → báo `LIMIT_REACHED`, liên kết Kho tiện ích.

## 11. Thông tin cửa hàng — `/profile`

Logo (một logo cho cả shop, BR-034), giới thiệu (≤ 2000 ký tự), số điện thoại, giờ mở cửa, **mã Zalo OA** (dãy 5–25 chữ số, để nút Quan tâm OA và Chat với OA chạy trong Zalo). Địa chỉ nằm ở **Chi nhánh**, không ở đây. Lưu thì Mini App thấy ngay.

## 12. Tài nguyên, Kho tiện ích, Ví Credit

- **Tài nguyên** (`/usage`): từng hạn mức (dung lượng ảnh, số mục theo loại, chi nhánh): giới hạn, đã dùng, thanh tiến độ; mục **Tiện ích còn hạn** với ngày hết hạn (BR-060).
- **Kho tiện ích** (`/addons`): thẻ tiện ích (tên, quyền lợi, giá Credit, 12 tháng), nút mua; thiếu Credit thì báo và liên kết Ví (BR-061).
- **Ví Credit** (`/wallet`):
  - số dư;
  - **Nạp Credit**: tài khoản nền tảng, mã QR, nội dung `NAP…`; chưa xác minh email thì ẩn mã nạp (BR-063);
  - **Lịch sử**: sổ cái (nạp, mua, điều chỉnh);
  - **Hóa đơn** (`BillingSection`): thông tin xuất hóa đơn (công ty / cá nhân, MST, tên, địa chỉ, email) và danh sách hóa đơn với trạng thái chờ / đã ghi số (BR-064).

## 13. Kho mẫu — `/mau`

- `/mau`: lưới thẻ mẫu, **Tìm mẫu**, lọc **Ngành** (spa, thời trang, F&B, siêu thị mini).
- `/mau/:slug`: xem trước trên khung điện thoại (`TemplatePhone`), nút **Dùng mẫu**.
- `/mau/:slug/tao`: **Tạo cửa hàng từ mẫu**. Chưa đăng nhập → sang đăng ký kèm `templateSlug`; đã đăng nhập → tạo shop thêm (tối đa 10 shop làm OWNER, BR-008, BR-040). Lỗi tạo thì có nút thử lại (`Retry`).

## 14. Quản trị nền tảng — `/platform/*`

- **Nạp tiền cần xử lý** (`/platform/topups`): giao dịch vào tài khoản nền tảng chưa khớp ví (lý do `review`). Mỗi dòng:
  - **Gán** cho mã nạp: tra shop theo mã trước, nhập ghi chú và **mật khẩu**;
  - **Đóng**: Đã hoàn tiền / Bỏ qua, ghi chú, mật khẩu.
- **Hóa đơn tiền nạp** (`/platform/invoices`): lọc chờ ghi số / đã ghi số; **Ghi số** (ký hiệu, số, ngày); **Thay thế** hoặc **Điều chỉnh** hóa đơn đã ghi số (lý do); lịch sử sửa. Mọi thao tác nhập lại mật khẩu (BR-064, BR-066).

---

## 15. Thêm màn mới

Xong khi:
- [ ] `app/(admin)/<route>/page.tsx` (hoặc `app/<route>/` nếu công khai) chỉ ghép, không tự bọc `<Shell>`; màn ở `features/<feature>/components/`, logic thuần ở `features/<feature>/lib/` có spec.
- [ ] Thêm mục vào `NAV_GROUPS` trong `Shell.tsx` (nếu có menu) và bảng mục 1.
- [ ] Nút sửa tôn trọng `canEdit` / `isManager`; vai trò khớp `@MerchantRoles` của API ([`05-api.md`](05-api.md)).
- [ ] Có trạng thái tải, lỗi, rỗng theo mục 2.1; form có cảnh báo rời trang khi chưa lưu.
- [ ] Menu chọn trong khung hoặc đổi ngữ cảnh theo mục 2.2, không dùng `<select>` gốc.
- [ ] Theo `../.kiro/design_rules.md`: token, icon, chọn ảnh qua `MediaLibrary`, mục Layout (khung, breakpoint, lớp nổi), UX (4 trạng thái, xác nhận, chạm 44px), Component Portal (dùng lại trước khi tạo).
- [ ] Kiểm trên trình duyệt (preview) trước khi báo xong.
