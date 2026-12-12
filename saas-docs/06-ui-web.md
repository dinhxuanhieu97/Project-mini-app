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

**Thanh bên trái (từ 1024px)**, nền trắng phẳng cách mép 16px, rộng 260px, thu gọn còn 84px (nút tròn trên mép phải hoặc phím `[`; nhớ trong `localStorage` khóa `portal-nav-collapsed`). Từ trên xuống:
1. Dấu chữ cái + tên cửa hàng đang chọn + "Mini App Portal" (bấm về Tổng quan).
2. Menu theo nhóm như mục 1: Tổng quan; Bán hàng; Nội dung; Giao diện; Cửa hàng; Sắp ra mắt; Tài khoản & gói (có Cài đặt). Quản trị nền tảng thấy thêm nhóm **Quản trị** (Nạp tiền, Hóa đơn).
3. Số đếm cạnh menu (thu gọn thì thành chấm):
   - **Đơn hàng**: số đơn chờ xác nhận;
   - **Lịch hẹn**: số lịch chờ xác nhận;
   - **Quản trị › Hóa đơn**: số hóa đơn chờ ghi số, kèm số quá 1 ngày.
   Tiêu đề tab trình duyệt hiện tổng đơn + lịch chờ. Thu gọn thì rê chuột hiện nhãn nổi bên phải.
4. Hàng tài khoản (avatar, tên, vai trò, mũi tên; S132). Bấm mở menu nổi phía trên (gọn như menu ChatGPT, nội dung dùng chung với menu avatar ở topbar qua `AccountMenuBody`): avatar, tên, email · vai trò; **Ví Credit** và **Thông tin cửa hàng** (chỉ OWNER, ADMIN); **Tài nguyên**; **Cài đặt**; **Trợ giúp** (rê chuột hoặc bấm thì bung popup phụ bên cạnh: sang phải ở thanh bên, sang trái ở menu avatar topbar; Điều khoản dịch vụ, Chính sách dữ liệu; cảm ứng và màn dưới 640px thì bung xuống ngay trong menu); **Đăng xuất** (đỏ). Thu gọn thì chỉ còn avatar, menu mở sang phải; ngăn trượt mở lên trên như bản rộng. Esc, bấm ngoài hoặc đổi trang thì đóng (Esc trả focus về hàng).

**Topbar** (nền trắng phẳng, dính khi cuộn): "Nhóm › Trang" và ngày giờ Việt Nam; bên phải nút chọn **Cửa hàng** (menu tự dựng theo mục 2.2; đổi shop thì lưu `localStorage` `portal.shop` và nạp lại dữ liệu của shop mới; tài khoản chỉ có một shop thì hiện tên tĩnh, không có menu) và menu tài khoản (cùng nội dung với chân thanh bên).

**Chuông thông báo (S137, S140)** nằm ngay bên trái avatar. Danh sách lấy tối đa 50 đơn hàng và lịch hẹn online trong 7 ngày gần nhất từ `GET /v1/manage/alerts/history` của cửa hàng đang chọn. Chuông cũng hiện nhắc gói và hóa đơn chờ xuất khi tài khoản có dữ liệu tương ứng. Mục **Tất cả** chia hai nhóm **Chưa đọc** và **Đã đọc**. Bộ lọc **Chưa đọc** chỉ hiện các tin còn mới. Bấm một tin mở trang nghiệp vụ và đánh dấu tin đó đã đọc, **Đọc tất cả** đánh dấu toàn bộ mục hiện có. Số trên chuông giảm ngay sau thao tác và ẩn khi về 0. Trạng thái đọc lưu theo tài khoản và cửa hàng trong trình duyệt. Lịch sử nạp lại khi mở popup và mỗi 20 giây khi tab đang hiện. **Xem tất cả** mở trang `/alerts`. Popup đóng khi bấm ngoài hoặc nhấn Esc, với Esc focus quay về nút chuông.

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
| Chiều rộng nút chọn cửa hàng | Ôm nội dung bằng `max-content`. Tên dài rút gọn theo chiều rộng tối đa của topbar. Trên điện thoại, menu mở theo hai mép topbar. |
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
- Form gồm **Lịch nhận hẹn**, **Quy tắc đặt lịch** và **Nhân viên và sức chứa**. Ngày trong tuần là checkbox chọn nhiều. Mỗi giờ mở hoặc đóng có hai ô **Giờ** và **Phút**, theo hệ 24 giờ. Giá trị lưu giữ định dạng `HH:mm` (S142). Từ S144, toàn bộ form một cột, label trên ô, kiểm lỗi khi blur/submit; xem mục 17. Thứ tự hiển thị hiện tại: bật/tắt → ngày → giờ mở → giờ đóng → khoảng cách → đặt trước tối thiểu → tối đa → nhắc email → nhân viên → sức chứa (nếu không có nhân viên đang làm).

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
- [ ] Form nhiều cột giữ các ô nhập cùng hàng thẳng nhau khi nhãn xuống dòng. Xem [quy tắc căn hàng form](#quy-tắc-căn-hàng-form).
- [ ] Menu chọn trong khung hoặc đổi ngữ cảnh theo mục 2.2, không dùng `<select>` gốc.
- [ ] Theo `../.kiro/design_rules.md`: token, icon, chọn ảnh qua `MediaLibrary`, mục Layout (khung, breakpoint, lớp nổi), UX (4 trạng thái, xác nhận, chạm 44px), Component Portal (dùng lại trước khi tạo).
- [ ] Kiểm trên trình duyệt (preview) trước khi báo xong.

### Quy tắc căn hàng form

- Cho nhãn dài xuống dòng và giữ nhãn ở đầu hàng. Căn đáy các ô nhập thuộc cùng hàng theo nhãn cao nhất, để nhãn một dòng và hai dòng vẫn có các ô nhập thẳng nhau.
- Dùng cùng chiều cao hiển thị cho `input`, `select` và ô số có đơn vị trong cùng hàng. Đo cả khung ngoài của ô có đơn vị. S143 dùng 44 px; từ S144, form Cài đặt đặt lịch chuyển một cột, ô cao 48 px. Quy tắc căn hàng vẫn áp dụng cho form nhiều cột khác.
- Kiểm khi nhãn dài thực sự xuống dòng ở màn hẹp, cùng với 375 px và desktop. Đối chiếu cả cạnh trên và cạnh dưới của các ô cùng hàng. Với S143, nhãn **Khoảng cách khung giờ** xuống hai dòng ở 350 px và hai ô trong hàng vẫn thẳng nhau.

## 16. Tổng hợp sửa lỗi UI Portal

Các lỗi và thiếu sót đã xử lý quanh nút chọn cửa hàng, chuông thông báo và form Lịch hẹn. Bằng chứng từng lần sửa nằm trong [nhật ký quyết định](../decision.md).

| Khu vực | Vấn đề đã gặp | Cách sửa và bằng chứng |
|---|---|---|
| Chọn cửa hàng (S130) | Menu chọn gốc bị lệch trong trình duyệt nhúng và khó phân biệt cửa hàng trùng tên. | Menu tự dựng có vai trò, mã phân biệt, điều hướng bàn phím và trả focus khi nhấn Esc. |
| Chuông thông báo (S137, S138) | Topbar thiếu chuông và lịch sử riêng cho đơn, lịch hẹn. | Gắn chuông trước avatar, lấy lịch sử theo cửa hàng. Đã kiểm popup rỗng, tải lại khi lỗi, Esc và bấm ngoài ở 375 px. |
| Trạng thái đọc (S140) | Bấm từng tin chưa ghi nhận đã đọc nên số trên chuông giữ nguyên. | Ghi nhận khi mở tin, tách nhóm Chưa đọc/Đã đọc và dùng cùng nguồn cho số đếm. Đã kiểm đọc từng tin, nhận tin mới, đọc tất cả, tải lại và đồng bộ giữa hai tab. |
| Chiều rộng nút cửa hàng (S141) | Nút rộng cố định 240 px, thừa khoảng trống khi tên ngắn. | Dùng `max-content` và giới hạn theo màn hình. Nút Luna Spa rộng 114 px ở viewport 1080 px, danh sách nằm trong màn ở 375 px. |
| Cài đặt đặt lịch (S142) | Các trường nối tiếp một cột, khó quét theo nhóm. | Chia ba nhóm, dùng checkbox cho ngày trong tuần và hai ô Giờ/Phút theo hệ 24 giờ. Đã kiểm chọn bằng bàn phím, lưu và tải lại ở 375 px. |
| Quy tắc đặt lịch (S143) | Nhãn xuống dòng làm một ô chọn thấp hơn ô kế bên. | Căn đáy các ô cùng hàng và thống nhất chiều cao 44 px. Đã đo tại 350, 375 và 1115 px. |


## 17. Audit Lịch hẹn (S144)

Ngày 11/12/2026. Phạm vi: local `/bookings`, tab Danh sách và Cài đặt đặt lịch, khung Portal dùng chung; shop demo Luna Spa. Giữ vị trí sidebar/topbar/nội dung desktop. Theo yêu cầu riêng về form, bên trong form chuyển một cột. Không đổi endpoint, thứ tự trường hoặc định dạng payload.

### Năm vấn đề lớn nhất trước khi sửa

| Ưu tiên | Vấn đề phân cấp/mật độ | Quyết định |
|---|---|---|
| 1 | Gradient và bóng khung lớn cạnh tranh với nội dung | Nền phẳng, thẻ trắng; giảm bóng khung |
| 2 | Tab, ngày được chọn và nút lưu đều xanh nổi bật | Nút hành động chính xanh đặc; tab nền nhạt, ngày viền |
| 3 | Form 4 cột desktop/2 cột mobile, nhãn dài ngắt dòng | Một cột, đọc từ trên xuống, giữ ba nhóm và thứ tự trường |
| 4 | Chữ phụ 12–13px, nhóm cách nhau ít | Nhãn 14px, nội dung/ô nhập 16px, nhóm 20px, trang 24px; phân nhóm bằng khoảng cách và đường phân cách |
| 5 | Tab cao 35px; tương phản chữ nút chưa đủ | Vùng nhấn ≥44px, ô form 48px; đổi xanh để chữ trắng đạt 5,99:1 |

Quy chuẩn màu, spacing và chữ nằm ở [design_rules](../.kiro/design_rules.md#quy-chuẩn-lịch-hẹn-và-khung-portal-s144). Năm màu gốc: trắng `#FFFFFF`, nền `#F4F6F8`, chữ `#172B4D`, xanh `#175CD3`, đỏ lỗi `#B42318`. Màu phụ pha từ màu gốc. Spacing 4/8/12/16/24/32px; typography 14/16/20/24px, line-height 1.5. Không có gradient trong trạng thái đã kiểm.

### Form và trạng thái

- Chỉ validate khi blur hoặc submit. Gõ `0` ở số ngày chưa hiện lỗi; Tab mới hiện “Nhập số ngày nguyên từ 1 đến 60.”; sửa thành `14` và Tab thì xóa lỗi.
- Submit kiểm toàn form và focus trường sai đầu tiên. Blur sang nút Lưu nhường cho submit để lỗi không làm nút dịch giữa pointerdown và click.
- Nhãn tên nhân viên luôn hiện; không chỉ có placeholder. Lỗi có `aria-invalid` và `aria-describedby`.
- Đang lưu: khóa ô/nút, nút “Đang lưu…”, form `aria-busy`, trạng thái qua live region. Focus có viền rõ. Role STAFF vẫn chỉ xem.
- PUT thật trên demo thành công, giữ giờ `09:00`–`12:00`, số ngày `14`; không thêm call mới. Dữ liệu sai bị chặn trước PUT. Các test API chéo tenant tiếp tục qua.

### Responsive và vòng sửa sau khi chụp

| Viewport | Thành phần lỗi trước / trong vòng rà | Kết quả cuối |
|---|---|---|
| 390px | Nhãn dài trong form hai cột; nhãn thanh dưới bị cắt khi tăng cỡ chữ | Form một cột; nhãn thanh dưới được xuống dòng; không tràn ngang; vùng nhấn ≥44px |
| 768px | Tab 35px, form còn nhiều cột | Tab ≥44px; form một cột; khung dùng điều hướng tablet như trước |
| 1440px | 4 trường cùng hàng, gradient/bóng làm nhiều điểm nhấn | Giữ bố cục khung desktop; form một cột và màu phẳng |
| 320/350/1024px | Kiểm bổ sung các độ rộng giữa breakpoint | Không tràn ngang và không có control được đo dưới 44×44px |

Danh sách Lịch hẹn đã là card trước S144, tiếp tục xếp chồng dưới 768px. Không có bảng dữ liệu trong hai tab này để chuyển đổi. Không tuyên bố đã sửa bảng ở các route khác.

### Accessibility — trước và sau

Đối chiếu [WCAG 2.2 Quick Reference của W3C](https://www.w3.org/WAI/WCAG22/quickref/). Mốc 44px là yêu cầu riêng của task; WCAG 2.2 AA 2.5.8 có mốc tối thiểu 24px và ngoại lệ, không nhầm hai mức.

| Vấn đề | Trước khi sửa | Sau khi sửa |
|---|---|---|
| Tương phản chữ (1.4.3) | Trắng trên xanh #1677FF: 4,10:1, trên đầu gradient #4096FF: 2,99:1; nhãn nhóm #8B95A5 trên trắng: 3,03:1 | Trắng trên xanh mới 5,99:1; chữ chính trên trắng 14,10:1; chữ lỗi 6,57:1; axe không báo lỗi tương phản trên các trạng thái cơ sở đã quét |
| Vùng nhấn | Tab 35px, nút thu gọn 30px; đóng drawer 36px | Nút, link thao tác, select và vùng label checkbox được kiểm ≥44×44px; form control 48px |
| Nhãn/lỗi (1.3.1, 3.3.1, 3.3.3) | Tên nhân viên chỉ placeholder; lỗi native/khối chung, thiếu chỉ dẫn từng trường | Label hiện; lỗi sửa được, nối đúng ô; focus lỗi đầu tiên khi submit |
| Focus/bàn phím (2.1.1, 2.4.7) | Focus chưa thống nhất; Esc drawer mất vị trí focus | Viền 3px; Tab/Shift+Tab vòng trong drawer, nền inert; đóng trả đúng nút mở; shop và chuông Enter/Esc vẫn hoạt động |
| Nút icon (4.1.2) | Các nút menu/chuông/tài khoản đã có tên ARIA | Giữ tên và trạng thái mở/đóng; không phát hiện nút icon vô danh trong phạm vi quét |
| Trạng thái (4.1.3) | Nút đổi chữ lúc lưu, thiếu trạng thái form được công bố | aria-busy, live region, disabled trong lúc PUT; lỗi có role alert |
| Reduced motion | Media query liệt kê từng component, chưa phủ hết transition | Tắt animation/transition trong khung; kiểm computed style khi reduce |
| Reflow (1.4.10) | Hai cột gây nhãn dài khó đọc | Một cột, kiểm tới 320px không cuộn ngang |

Axe-core 4.10.3: quét thẻ WCAG 2 A/AA, 2.1 AA và 2.2 AA trên hai tab ở 390/768/1440. Kiểm thêm thao tác bàn phím, blur, submit, lỗi giờ và loading. Đây là audit phạm vi màn hình, chưa phải chứng nhận WCAG toàn Portal; chưa kiểm VoiceOver/NVDA, Safari/Firefox hay toàn bộ route/luồng modal khác.

### Ảnh và bằng chứng

Ảnh PNG chụp trực tiếp Chrome local, viewport rộng đúng số px, cao 960px (ảnh trạng thái 390×844). Ảnh các phần của form được tách để chữ đọc rõ; đây là ảnh viewport, không phải ảnh mockup. Ẩn riêng nút dev-tools Next.js khi xuất ảnh, không sửa nội dung ứng dụng.

| Màn hình | 390px | 768px | 1440px |
|---|---|---|---|
| Danh sách | [Ảnh](images/s144-bookings-390.png) | [Ảnh](images/s144-bookings-768.png) | [Ảnh](images/s144-bookings-1440.png) |
| Đầu form | [Ảnh](images/s144-settings-390.png) | [Ảnh](images/s144-settings-768.png) | [Ảnh](images/s144-settings-1440.png) |
| Quy tắc đặt lịch | [Ảnh](images/s144-rules-390.png) | [Ảnh](images/s144-rules-768.png) | [Ảnh](images/s144-rules-1440.png) |

[Ảnh lỗi và focus](images/s144-error-390.png) · [Ảnh loading/disabled](images/s144-loading-390.png). Kết quả kiểm và test: [decision.md S144](../decision.md#s144-audit-lịch-hẹn-form-responsive-và-accessibility---2026-12-11).


## 18. Thông báo thao tác (S146)

Rà ngày 11/12/2026 theo phản hồi trang Thanh toán. Đây là thông báo kết quả thao tác tại màn hình, khác chuông lịch sử S137/S140 và thông báo hệ điều hành. [Quy tắc triển khai](../.kiro/design_rules.md#thông-báo-thao-tác-portal-s146).

| Loại | Trước | Sau / quy tắc |
|---|---|---|
| Lưu tài khoản nhận tiền | `.alert` trắng giống hướng dẫn, thiếu role status; vẫn báo đã lưu khi sửa tiếp | `StatusNotice` sau nút Lưu, dấu xác nhận, nền xanh nhạt theo token; nút đóng; xóa khi sửa tiếp/submit mới; live region ngoài form có key |
| Lưu/gửi thử email | `.alert` trung tính, thiếu role status | Cùng `StatusNotice`, xóa khi sửa/submit; live region ngoài form |
| Lưu cài lịch | Live region chữ trần, khác các màn | Cùng `StatusNotice`, đóng thủ công/xóa khi sửa; loading có thông báo riêng |
| Thành công ở Builder, logo, Tổng quan, Thành viên, ảnh mẫu, hồ sơ, tiện ích, nhập CSV, quản trị nạp tiền/hóa đơn, lịch hẹn và flash khung | Các block `.alert--ok` tự viết | Chuyển sang component chung, giữ nội dung và nghiệp vụ |
| Lỗi API/form | `ErrorBox` đã role alert, có danh sách issues | Giữ tại form/ô nhập, không tự biến mất; không đổi thành success |
| Quyền truy cập, số đơn chờ, hướng dẫn cấu hình | `.alert` thông tin | Giữ banner thông tin, không thêm dấu “thành công” |
| Khóa webhook | Vùng chỉ hiện một lần | Giữ vùng riêng, không đưa vào toast hoặc tự ẩn |
| Chuông/banner đơn mới/thông báo trình duyệt | Kênh sự kiện vận hành | Không thay đổi luồng, số đếm hay API trong S146 |

Không thêm toast nổi hoặc timer. Thành công đọc bằng `role=status`, `aria-live=polite`, `aria-atomic=true`; icon trang trí ẩn với screen reader. Màu từ token sẵn có; thông báo dài xuống dòng, nút đóng 44px. Với các kết quả mang tính báo cáo (CSV, cập nhật ảnh), giữ nội dung để đọc lại.

Kiểm Chrome local ở 1440 và 390px: thông báo thành công, đóng, sửa lại dữ liệu làm mất success, submit lỗi không còn success, mật khẩu bị xóa sau submit; không tràn ngang; axe không vi phạm trong component thông báo. Endpoint account GET/PUT được mock trong browser test; **không lưu/đổi tài khoản nhận tiền hoặc tạo khóa thật**, không gửi thư thử. Typecheck Portal và 197 test đạt.

Ảnh dùng dữ liệu giả lập: [Desktop](images/s146-payment-success-1440.png), [Mobile](images/s146-payment-success-390.png), [Lỗi](images/s146-payment-error-390.png). Xem nhật ký [S146](../decision.md#s146-thống-nhất-thông-báo-thao-tác---2026-12-11).


## 19. Form Thêm lịch cho khách (S147)

Hai nhóm semantic **Lịch hẹn** và **Thông tin khách** dùng fieldset/legend. Dịch vụ giữ toàn hàng; ngày/giờ và tên/điện thoại thành hai cột từ 640px, một cột dưới đó; nhân viên tùy chọn (khi có nhân viên đang làm); ghi chú textarea ba dòng, tối đa 500 ký tự. Giữ thứ tự và API cũ.

Label trên ô có htmlFor/id; `*` chỉ trường bắt buộc, tùy chọn ghi “Không bắt buộc”. Câu diễn đạt của yêu cầu về dấu `*` có thể hiểu hai cách; triển khai theo quy ước này và đã thông báo trước khi sửa. Không gắn `*` cho mọi trường vì sẽ không phân biệt được bắt buộc/tùy chọn.

Tên/điện thoại có autocomplete cho nhóm khách hàng; điện thoại dùng bàn phím tel. Không dùng placeholder thay label. Kiểm schema và khoảng ngày khi blur/submit; không báo trong khi gõ, sửa xong blur mới xóa lỗi. Lỗi dưới ô có aria-invalid/describedby; lỗi API SLOT_TAKEN ở Giờ hẹn, SERVICE_UNAVAILABLE ở Dịch vụ, issues.path ánh xạ về field, lỗi chung ở ErrorBox.

Nút **Tạo lịch hẹn** → **Đang tạo lịch…**, khóa toàn form và dùng latch chặn gửi kép. Submit lỗi giữ nguyên dữ liệu, kể cả nhiều dòng ghi chú; thử lại cùng nội dung giữ clientRef; thành công mới xóa trạng thái chưa lưu và trả lịch cho danh sách. Không thay payload/endpoint.

[Quy tắc tái sử dụng](../.kiro/design_rules.md#form-nhập-nghiệp-vụ-ngắn-s147) gồm 5 quy tắc. Chỉ áp dụng form nhập nhanh; không thay yêu cầu một cột của form Cài đặt đặt lịch S144. Thiết kế tham khảo skill evon:ui-ux (component nhỏ), giữ token/CSS/control sẵn có của SaaS; không cài thư viện hoặc đổi scrollbar toàn ứng dụng.

Kiểm Chrome 375/390/768/1099/1440: không tràn ngang, control ≥44px, label liên kết, axe form 0 lỗi. Kiểm required focus, blur điện thoại, note textarea, POST lỗi giữ dữ liệu, loading, chống gửi đôi và retry cùng clientRef bằng API mock (không tạo lịch thật). [Ảnh 390](images/s147-add-booking-390.png) · [768](images/s147-add-booking-768.png) · [1440](images/s147-add-booking-1440.png) là trạng thái lỗi giờ giả lập để chứng minh dữ liệu được giữ.

Probe của skill đã chạy quick 390/1440 với phiên local và mở form: P1 cuộn sau khi click Thêm lịch là hành động của kiểm thử, không phải trang tự cuộn khi tải; P2 tab “Đã hủy” rớt hàng ở 390px thuộc bộ lọc danh sách ngoài form (S148). Probe khuyên thay native date/time theo gu skill; không áp dụng vì phạm vi này giữ control gốc có sẵn, native hỗ trợ bàn phím/thiết bị tốt và kiểm axe đạt. Bằng chứng/test xem decision.md [S147].


### Bộ lọc Lịch hẹn mobile (S148)
Dưới 480px, bốn bộ lọc trạng thái xếp lưới 2×2, mỗi nút tối thiểu 44px. Từ 480px giữ bố cục cũ. Tab Danh sách/Cài đặt không áp dụng lưới này. Đã kiểm preview 390px và chọn Đã hủy.
