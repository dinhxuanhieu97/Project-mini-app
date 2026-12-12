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

## Quy chuẩn Lịch hẹn và khung Portal (S144)
- Spacing dùng thang 4/8/12/16/24/32px; typography nội dung Lịch hẹn 14/16/20/24px, line-height 1.5. Label luôn ở trên ô; tiêu đề nhóm 20px, tiêu đề trang 24px.
- Năm màu gốc Portal: `--surface #FFFFFF`, `--bg #F4F6F8`, `--text #172B4D`, `--primary #175CD3`, `--danger #B42318`; màu chữ phụ, viền và nền chọn pha bằng `color-mix` từ màu gốc. Không gradient trong khung và Lịch hẹn. Ngoại lệ placeholder Mini App ở mục Component chuẩn không áp dụng cho Dashboard này.
- Form Cài đặt đặt lịch dùng một cột ở mọi kích thước, giữ thứ tự trường và API. Kiểm khi blur hoặc submit; không kiểm lúc gõ. Lỗi nêu cách sửa, gắn `aria-invalid`/`aria-describedby`; submit lỗi focus ô đầu tiên. Tránh thông báo blur đẩy nút Lưu khỏi vị trí giữa pointerdown và click.
- Control trong form cao 48px (khung ngoài ô số cũng 48px), vùng nhấn khung tối thiểu 44×44px. Menu dạng modal khóa focus và nền bằng `inert`, Esc/đóng trả focus về nút mở. Reduced motion phải kiểm **computed style**, không chỉ kiểm có media query.
- Kiểm viewport 390/768/1440 và thêm 320px để phát hiện reflow; danh sách lịch giữ dạng card. Các bảng ở màn khác khi sửa phải có card dưới 768px, desktop giữ cấu trúc bảng.
- Báo cáo axe không thay cho chứng nhận WCAG toàn ứng dụng; luôn ghi rõ trang, trạng thái và giới hạn đã kiểm. Bằng chứng [S144](../saas-docs/06-ui-web.md#17-audit-lịch-hẹn-s144).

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
- **Form nhiều cột:** cho nhãn xuống dòng và căn cạnh trên của các nhãn trong hàng. Các ô nhập cùng hàng, gồm cả ô số có đơn vị, dùng cùng chiều cao và căn đáy với nhau. Kiểm ở 375 px và độ rộng hẹp nhất được hỗ trợ với ít nhất một nhãn xuống dòng. Xem ví dụ [Quy tắc đặt lịch](../saas-docs/06-ui-web.md#quy-tắc-căn-hàng-form).
- Chữ giao diện là tiếng Việt có dấu, nói cái người dùng làm được, không lộ mã lỗi hay tên kỹ thuật; nhất quán một từ cho một khái niệm ("cửa hàng", "đơn hàng", "lịch hẹn").
- Thời gian hiển thị theo giờ Việt Nam (UTC+7); tiền theo `vi-VN` kèm "đ".
- Mục tiêu chạm tối thiểu 44×44px (nút, dòng menu, ô chọn); khoảng cách giữa hai mục chạm ≥ 8px.
- Không bắt người dùng nhớ: trạng thái (đơn chờ, lịch chờ, hóa đơn) hiện thành số/chấm ngay trên menu.

## Form nhập nghiệp vụ ngắn (S147)
Áp dụng khi tối ưu form nhập nhanh như **Thêm lịch**, không thay quy tắc form Cài đặt đặt lịch một cột của S144. Đây là ngoại lệ có phạm vi, không đổi mọi form sang cùng một bố cục.
1. Nhóm trường liên quan bằng `fieldset`/`legend`; hai cột cho các cặp ngắn khi đủ rộng (Thêm lịch: ≥640px), một cột khi hẹp. Giữ thứ tự DOM/Tab. Nhãn xuống dòng không làm lệch ô cùng hàng (S143); dùng chung hàng label/control/error khi có hai cột.
2. Label luôn nằm trên, `htmlFor` khớp `id` duy nhất; placeholder chỉ gợi ý. `*` là bắt buộc, có câu giải thích đầu form và thuộc tính `required`; tùy chọn ghi “Không bắt buộc”. Ghi chú dùng `textarea`, giới hạn theo schema.
3. Đúng type/autocomplete: tên `text` + `section-booking-customer name`, điện thoại `tel`/`inputMode=tel` + `section-booking-customer tel`; ngày/giờ dùng date/time. Không thêm trường email/number nếu nghiệp vụ không có.
4. Validate lúc blur và submit, không lúc gõ. Lỗi cụ thể dưới ô, liên kết `aria-invalid`/`aria-describedby`; submit focus lỗi đầu. Map lỗi API có path về đúng ô; lỗi chung giữ ErrorBox. Không reset khi submit thất bại; blur sang nút submit nhường kiểm tra cho submit để không hụt click (S144).
5. Nút chính gọi đúng hành động (“Tạo lịch hẹn”), loading đổi chữ + disabled + aria-busy/status; khóa đồng bộ chống submit kép. Retry cùng nội dung giữ clientRef chống trùng. Kiểm bàn phím, focus, loading/error/rỗng và desktop/mobile; không tạo bản ghi thật để chỉ kiểm hình.

## Thông báo thao tác Portal (S146)
- **Thành công:** dùng `StatusNotice` trong `components/ui/ui.tsx`, có dấu xác nhận và live region polite. Đặt gần thao tác, sau nhóm nút nếu là lưu form; không phủ nội dung/topbar. Component không gọi API.
- Form có thể sửa tiếp: xóa thông báo thành công khi sửa dữ liệu hoặc bắt đầu request mới; cung cấp đóng thủ công. Không tự ẩn theo timer. Đặt live region ngoài form có `key` để lưu không dựng lại vùng thông báo.
- **Lỗi:** dùng `ErrorBox` (`role=alert`) hoặc lỗi tại trường nối `aria-describedby`; giữ cho tới sửa/thử lại. Không biến lỗi thành toast tự mất.
- **Cảnh báo/hướng dẫn lâu dài:** `.alert--warn`/`.alert` theo ngữ nghĩa, không dùng success cho quyền truy cập, bước cấu hình hoặc khóa webhook. Khóa chỉ hiện một lần phải ở vùng riêng để người dùng sao chép, không tự đóng.
- **Đang xử lý:** disabled + chữ mô tả tiến trình, `aria-busy`/status khi phù hợp; không dùng dấu thành công trước khi API trả thành công.
- Chuông lịch sử, banner đơn/lịch mới và thông báo hệ điều hành là các kênh sự kiện riêng, không dùng để báo “Đã lưu”. Bảng audit ở [UI mục 18](../saas-docs/06-ui-web.md#18-thông-báo-thao-tác-s146).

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
