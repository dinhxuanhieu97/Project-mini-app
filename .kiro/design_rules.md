# Design Rules – SaaS Mini App

> Đối chiếu với mã ngày 07/12/2026 (S96); mục Layout, UX, Component Portal thêm ngày 09/12/2026 (S131, rút từ S119–S130).

## Nguyên tắc chung
- Thiết kế ưu tiên **mobile-first**: màn hình 375px là baseline; không dùng layout cố định px.
- Tất cả màu sắc, font, shadow đặt qua CSS custom properties (`--blk-*` cho blocks/runtime; Portal dùng `--primary`, `--text`, `--muted`, `--border`, `--bg`, `--danger` trong `globals.css`). Không hardcode màu trong component.
- Không dùng inline style ngoại trừ `themeVars()` ở root và các giá trị tính theo JS (ví dụ scroll offset).
- Tất cả hành động có trạng thái `:disabled` và `:focus-visible` rõ ràng.
- Mọi ảnh có `alt` text hoặc `aria-hidden="true"` nếu chỉ là trang trí.

## Class naming
- Package `blocks`: tiền tố `blk-` (ví dụ `blk-button`, `blk-card`).
- Runtime: tiền tố `rt-` (ví dụ `rt-frame`, `rt-toast`).
- Portal (builder): không tiền tố, dùng BEM (`block-item`, `block-item--open`).
- Không dùng Tailwind, không dùng CSS Modules – một file `blocks.css` duy nhất cho package blocks.

## Component chuẩn
- **`<Media>`**: mọi ảnh trong blocks dùng `<Media src={...} icon="..." className="...">`. Không dùng `<img>` trực tiếp trừ khi outside blocks (ví dụ category thumbnail).
- **`<Icon>`**: icon trong Mini App (blocks, runtime) lấy từ `Icon` của `@saas/blocks`, không viết SVG thẳng trong component.
- Portal: icon của nút thao tác Builder đặt trong `components/ui/IconButton.tsx` (bảng `PATHS`); thêm icon mới thì thêm vào đó. Hiện còn SVG viết thẳng ở `PasswordInput`, `PhonePreview`, `SetupGuide`, `ProductBrand`, `BlockPicker` (nợ, gom dần về một chỗ khi sửa các file này).
- **`<ProductCard>`**: hiển thị sản phẩm trong lưới. Không tạo card sản phẩm mới.
- Placeholder khi không có ảnh: gradient subtle (`--blk-muted` → `--blk-surface`) + icon ở giữa.

## Builder (Portal)
- Form field được derive tự động từ Zod schema qua `deriveForm()`. Không viết form field thủ công trừ khi không thể express qua schema.
- Mọi chỗ chọn ảnh (Builder, Thông tin cửa hàng, nội dung) dùng hộp thư viện ảnh chung `components/ui/MediaLibrary.tsx` (`ImagePicker`, `GalleryPicker`); không dùng `<input type="file">` riêng, không nhập URL tay.
- Thuộc tính chuỗi có pattern `^https?` (`MediaUrl`) tự thành ô chọn ảnh.
- Logo dùng chung một logo cửa hàng (`ShopLogoField`): `logoUrl` của khối Đầu trang và khối OA bị loại khỏi form (`FORM[type].omit`) (S101).
- `SKIP` chỉ chứa `style` (màu riêng của khối có UI ở `BlockEditor`). Thuộc tính không muốn hiện thì thêm vào `FORM[type].omit`; test `schema-form.spec.ts` báo lỗi khi thuộc tính mới thiếu nhãn hoặc chưa loại có chủ đích.
- Thứ tự field theo `FORM[type].order`; nếu không khai thì theo thứ tự trong schema.

## Layout (Portal)
- **Một khung duy nhất**: trang quản trị nằm trong `app/(admin)/`, `layout.tsx` bọc `Shell` một lần. Page không tự bọc `<Shell>` (test `structure.spec.ts` chặn). Khung không được dựng lại khi chuyển trang.
- Khung do token quyết định: `--side-w` 260px, `--side-w-collapsed` 84px, `--shell-gap` 16px, `--radius-panel` 22px, `--radius-control` 13px. Không viết lại số này trong component.
- Breakpoint khung: ≥ 1024px có thanh bên + topbar; dưới 1024px dùng ngăn trượt + thanh điều hướng dưới (tối đa 5 mục). Kiểm ở 375px, 768px, 1280px trước khi báo xong.
- Nội dung trang là một cột `div.stack` (khoảng cách theo token), mỗi khối là `.card`; không lồng card trong card quá 1 tầng.
- Không để trang cuộn ngang. Bảng rộng thì bọc vùng cuộn ngang riêng; chữ dài thì `overflow-wrap: anywhere` hoặc cắt `text-overflow: ellipsis` kèm `title`.
- Phần tử dính (topbar, thanh dưới) không che nội dung: chừa `padding` cuối trang bằng chiều cao thanh dưới. `z-index` theo thang đang dùng trong `globals.css`: topbar 20, thanh dưới 25, thanh bên 30, menu nổi 40, ngăn trượt và hộp thoại 50, nhãn nổi 60, skip-link 70. Lớp mới chọn một bậc trong thang, không đặt số tùy ý.
- Lớp nổi không được tràn khỏi màn 375px (đặt `right: 0`, `width: max(100%, …)`, kiểm bằng `getBoundingClientRect`).

## UX
- **Mỗi màn có đủ 4 trạng thái**: đang tải, lỗi (`LoadError` có **Thử lại**), rỗng (nói là gì, vì sao rỗng, nút bắt đầu), có dữ liệu. Khung vẫn còn khi API lỗi.
- **Một hành động chính** mỗi khối (`.btn` đặc); hành động phụ dùng `btn--ghost`; hành động phá hủy dùng màu `--danger` và có xác nhận nêu rõ hậu quả ("Xóa 3 mục? Không hoàn tác được", nút "Xóa" / "Giữ lại", không dùng "OK").
- Có việc đang xử lý thì nút bị khóa và đổi chữ ("Đang lưu…"); xong thì báo kết quả ở đúng chỗ (dưới ô lỗi hoặc dải `flash`), không dùng `alert()`.
- Form: lỗi dưới đúng ô (`issues[].path`), nhãn luôn hiện (không chỉ placeholder), `aria-describedby` cho lỗi; rời trang khi chưa lưu thì hỏi (`useUnsaved`, `confirmLeave`).
- Chữ giao diện là tiếng Việt có dấu, nói cái người dùng làm được, không lộ mã lỗi hay tên kỹ thuật; nhất quán một từ cho một khái niệm ("cửa hàng", "đơn hàng", "lịch hẹn").
- Thời gian hiển thị theo giờ Việt Nam (UTC+7); tiền theo `vi-VN` kèm "đ".
- Mục tiêu chạm tối thiểu 44×44px (nút, dòng menu, ô chọn); khoảng cách giữa hai mục chạm ≥ 8px.
- Không bắt người dùng nhớ: trạng thái (đơn chờ, lịch chờ, hóa đơn) hiện thành số/chấm ngay trên menu.

## Component Portal
- **Dùng trước, tạo sau**: tìm trong `components/ui/` (`ui.tsx`, `IconButton`, `MediaLibrary`, `NavIcon`, …) trước khi viết mới. Cần biến thể thì thêm prop, không nhân bản component.
- Component trong `components/ui/` không gọi API, không đọc `useShop()`; chỉ nhận prop. Phần có nghiệp vụ nằm ở `features/<feature>/components/`.
- Mỗi component có đủ trạng thái: mặc định, hover, `:focus-visible`, `:disabled`, đang tải, lỗi (nếu có nhập liệu). Trạng thái do class/`aria-*` quyết định, không do style nội tuyến.
- **Không dùng `<select>` gốc** trong khung hoặc cho control đổi ngữ cảnh; dùng menu tự dựng như `shop-pick` (xem `saas-docs/06-ui-web.md` mục 2.2). Menu/popup: `aria-haspopup`, `aria-expanded`, đóng bằng Esc và bấm ngoài, trả focus về nút.
- Icon một bộ nét (stroke) 1.6–2px, kế thừa màu bằng `currentColor`; icon thuần trang trí có `aria-hidden="true"`.
- Chuyển động ≤ 200ms, chỉ `opacity`/`transform`/`scale`; mọi animation tắt dưới `@media (prefers-reduced-motion: reduce)`.
- Tên class theo BEM, thêm vào cùng nhóm trong `globals.css`; thêm class mới thì kiểm xem class cùng tên đã có chưa (S126: `.icon-btn` trùng làm nút menu hiện trên desktop).
- Thêm component hay biến thể mới thì cập nhật checklist mục 15 của `saas-docs/06-ui-web.md` nếu quy trình đổi, và viết spec cho phần logic thuần.

## Responsive breakpoints
- Mobile: < 480px (default, không cần media query)
- Tablet portrait: ≥ 480px (`@media (min-width: 480px)`)
- Desktop (Portal only): ≥ 768px cho nội dung; khung Shell đổi ở 1024px (xem mục Layout)

## Accessibility tối thiểu
- Button phải có text hoặc `aria-label`.
- Dialog/modal phải có `role="dialog"` và `aria-labelledby`.
- Error message gắn với input qua `aria-describedby` (**chưa làm** ở Portal; áp dụng cho form mới và khi sửa form cũ).
- Loading state dùng `role="status"`, error state dùng `role="alert"`.

## Không làm
- Không dùng `!important` trong CSS (còn 1 chỗ cũ: `.rt-slots__title` trong `saas-apps/src/app.css`).
- Không tạo component wrapper chỉ để add className – dùng className prop.
- Không animate layout shift (tránh CLS) – ảnh phải có kích thước xác định trước khi load.
- Không dùng emoji làm icon chức năng (ngoại trừ grip `⠿` đã có vì historical).
