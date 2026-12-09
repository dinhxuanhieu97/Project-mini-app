# Giao diện Mini App (khách của shop) — `saas-apps`

> **Đọc file này khi:** làm hoặc sửa một màn của Mini App, thêm trang hệ thống, đổi điều hướng, tích hợp `zmp-sdk`.
> **Nguồn sự thật cho:** các màn của Mini App, điều hướng, dữ liệu lưu trên máy khách, trạng thái lỗi khi mở app, giới hạn của môi trường Zalo.
> **Không chứa:** khối giao diện và App Config (xem [`02-rules.md`](02-rules.md) BR-035, `@saas/schema`), route công khai (xem [`05-api.md`](05-api.md) mục 5), Portal (xem [`06-ui-web.md`](06-ui-web.md)).

Khớp mã `../saas-apps/src` ngày 08/12/2026. **Chưa chạy trong Zalo thật** (mốc T4).

---

## 1. Mở app

- Một Mini App chung cho mọi shop; shop xác định bằng `?merchantId=<uuid>` ([ADR-001](decisions.md) D1). Có thêm `&preview=<mã>` thì hiện **bản nháp** và dải "đang xem thử" ở đầu màn.
- Lúc mở, `launch.ts` gọi `GET /v1/public/miniapp-launch` rồi dựng giao diện theo `config` (màu, tab, khối).
- Lỗi khi mở:

| Mã | Tiêu đề hiện | Khi |
|---|---|---|
| `missing_merchant` | Thiếu mã cửa hàng | đường dẫn không có `merchantId` |
| `preview_expired` | Mã xem thử đã hết hạn | `401 PREVIEW_EXPIRED` (quá 30 phút) |
| `not_published` | Cửa hàng chưa mở | shop chưa xuất bản hoặc bị tạm ngưng |
| lỗi mạng | — | nút thử lại |

## 2. Màn hình

| Màn (`View.page` trong `navigation.ts`) | File | Việc chính |
|---|---|---|
| Trang hệ thống: `home`, `products`, `services`, `news`, `cart`, `account`, `promotions`, `branches`, `orders`, `about` | `App.tsx` + khối `@saas/blocks` | danh sách cố định `SYSTEM_PAGES` (`saas-shared/schema/src/primitives.ts`); trang nào là tab dưới cùng do shop cấu hình (2–5 tab) |
| `product` | `ProductScreen.tsx` | ảnh (tối đa 5), chọn biến thể, số lượng, **thêm vào giỏ**, hỏi shop qua OA |
| `post` | `PostScreen.tsx` | bài tin tức |
| `service`, `booking`, `booked` | `BookingScreens.tsx` | xem dịch vụ → chọn ngày, giờ trống, nhân viên → nhập tên, SĐT → đặt → màn đã đặt có mã `LH-…` |
| `cart`, `checkout`, `ordered` | `CartScreen.tsx`, `CheckoutScreen.tsx`, `OrderScreens.tsx` | giỏ hàng → nhập tên, SĐT, địa chỉ, ghi chú, chọn COD / chuyển khoản → đặt → màn đã đặt có mã `DH-…` |
| (trong `ordered`, `orders`) | `TransferBox.tsx` | đơn chuyển khoản: số tài khoản shop, số tiền, nội dung = mã đơn bỏ gạch nối, mã VietQR; trạng thái tiền tự cập nhật |
| `orders` | `OrderScreens.tsx` | đơn và lịch hẹn đã đặt trên máy này (`MyBookings` ở đầu nếu có lịch) |
| `about` | `App.tsx` | giới thiệu, số điện thoại, giờ mở cửa của shop |
| `privacy` | `PrivacyScreen.tsx` | Chính sách dữ liệu (nội dung từ `@saas/schema` `legal.ts`), hiện **trong app** vì Zalo cấm mở website ngoài. Mở từ mục **Chính sách dữ liệu** ở trang Cá nhân, hoặc từ liên kết dưới phần liên hệ của màn Đặt hàng, Đặt lịch (quay lại vẫn giữ ô đã nhập). T6 |

Chữ hiển thị chung của shop (nhãn nút, câu báo) ở `shop-copy.ts`.

## 3. Điều hướng

- Ngăn xếp tối đa **20 màn**; nút quay lại bỏ màn trên cùng. Bấm một tab thì bắt đầu lại từ tab đó (`navigation.ts`, có test).
- Liên kết trong khối (banner, thao tác nhanh) chỉ trỏ tới trang hoặc mục trong app, **không** ra website ngoài ([ADR-001](decisions.md); schema `Link` không nhận URL ngoài).

## 4. Dữ liệu lưu trên máy khách

| Khóa `localStorage` | Nội dung |
|---|---|
| `saas.cart.<merchantId>` | giỏ hàng (sản phẩm, biến thể, số lượng) |
| `saas.orders.<merchantId>` | danh sách `clientRef` các đơn đã đặt |
| `saas.bookings.<merchantId>` | danh sách `clientRef` các lịch đã đặt |

- Khóa theo shop, nên giỏ của shop này không lẫn sang shop khác.
- Xem lại đơn, lịch bằng `clientRef` (`GET /v1/public/orders/:clientRef`, `/bookings/:clientRef`). Chưa có đăng nhập, nên đổi máy hoặc xóa dữ liệu trình duyệt là mất danh sách.
- Giá trong giỏ chỉ để hiện. Lúc đặt, Mini App gửi `expectedTotal`; máy chủ tính lại, lệch thì báo `PRICE_CHANGED` và cập nhật giỏ (BR-010).

## 5. Giới hạn môi trường Zalo

- Nút Quan tâm OA và Chat với OA gọi `zmp-sdk` (`followOA`, `openChat`) bằng **mã Zalo OA** của shop (`profile.zaloOaId`, nhập ở Portal `/profile`). Cầu nối ở `zmp.ts`; SDK chỉ được tải khi đang ở trong Zalo. Không làm được thì báo đúng lý do (S100):
  - ngoài Zalo: "Mở Mini App trong Zalo để …";
  - shop chưa nhập mã OA: "Cửa hàng chưa kết nối Zalo OA …";
  - SDK báo lỗi: "Chưa mở được … Vui lòng thử lại."
- Nút back của Zalo / Android đi qua lịch sử trình duyệt; hết lịch sử thì Zalo đóng app. Khi đang ở màn con, app giữ một mục lịch sử (`history.ts`): bấm back thì lùi một màn trong app thay vì thoát; lùi bằng nút trong app thì mục đó được gỡ (S16).
- Mã shop: đọc `?merchantId=` (deeplink `zalo.me/s/<AppID>/?merchantId=…` vẫn dùng được); không có thì lấy `VITE_MERCHANT_ID` lúc build, cho app riêng một shop (ADR-001 D1b).
- Phải **xin đồng ý trước** khi gọi API lấy SĐT, Follow OA, gửi thông báo; người dùng từ chối thì app không tự thoát ([ADR-001](decisions.md) mục "Những gì điều khoản nói" 7).
- Chỉ đăng nhập bằng Zalo; không form đăng nhập riêng.
- Không iframe, không tải mã từ xa; thêm loại khối thì build runtime mới (ADR-001 D2).

## 6. Chưa có (mốc T4 trở đi)

- Chạy thử trong Zalo và deploy bản Testing — chờ App ID (Q08). Không dùng `zmp-ui`: giao diện đã có bộ khối riêng.
- Đăng nhập khách bằng Zalo, định danh `(merchant_id, zalo_user_id)`; lịch sử đơn theo tài khoản thay vì theo máy.
- Màn xin đồng ý, trang "Thông tin" hiện cả nền tảng và shop, kênh khiếu nại (ADR-001 D5).

Danh sách việc và điều kiện "Xong khi": [`08-pilot.md`](08-pilot.md).
