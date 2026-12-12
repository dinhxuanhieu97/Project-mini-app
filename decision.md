# Decision Log – Kết quả implement và test

Mỗi issue sau khi implement và test xong sẽ được ghi vào đây: quyết định kỹ thuật, kết quả test, bằng chứng.

---

## Baseline test (trước khi thay đổi)

```
Chạy: pnpm test
```

Baseline (trước sprint): 5 test fail pre-existing trong `sample-images.int-spec.ts` (api).
Nguyên nhân: logic `sample-images` service chưa hoàn chỉnh, không liên quan đến 7 issues này.

---

## Kết quả cuối sprint (sau khi implement S16/S19/S23/S24/S27/S29/S30)

```
pnpm test
```

| Package           | Suites | Tests pass | Tests fail | Ghi chú                        |
|-------------------|--------|-----------|-----------|-------------------------------|
| @saas/schema      | 1      | 10        | 0         | ✅                            |
| @saas/blocks      | 1      | 20        | 0         | ✅                            |
| apps/api          | 35     | 265       | 5         | ⚠️ 5 fail = pre-existing (sample-images) |
| apps/runtime      | 7      | 32        | 0         | ✅                            |
| apps/portal       | 29     | 155       | 0         | ✅                            |
| **Tổng**          | **73** | **482**   | **5**     | 5 fail không do sprint này    |

> **Đối chiếu 07/12 (Claude):** chạy lại `pnpm -r test` trên cùng mã thì api **270/270 qua**, không có 5 fail ở `sample-images`; tổng 487/487. Số test sau sprint bằng đúng trước sprint, tức 7 mục trên chưa có test mới (xem `task.md` S95).

---

## S29 – dnd-kit thay HTML5 DnD

**Ngày**: 2026-12-07

**Quyết định**:
- Dùng `@dnd-kit/core@6.3.1` + `@dnd-kit/sortable@10.0.0` + `@dnd-kit/utilities`.
- Mỗi block item thành `<SortableBlockItem>` với `useSortable` hook.
- Giữ nút up/down để accessible qua keyboard và screen reader.
- Xóa `drag`/`over` state và toàn bộ native DnD event handlers.
- Dùng `verticalListSortingStrategy` vì danh sách block là list dọc.
- `PointerSensor` + `KeyboardSensor` → hỗ trợ cả cảm ứng và bàn phím.

**Thay đổi file**:
- `apps/portal/package.json` – thêm `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`
- `apps/portal/components/builder/BlockList.tsx` – refactor hoàn toàn sang dnd-kit

**Kết quả test**:
- Portal: 155/155 ✅
- Typecheck: pass ✅

---

## S23 – Media list + delete API

**Ngày**: 2026-12-07

**Quyết định**:
- Thêm `GET /v1/manage/media` trả về `{ items: MediaListItem[] }` với `{ id, url, contentType, size, createdAt }`.
- Thêm `DELETE /v1/manage/media/:mediaId` xóa DB row trước rồi xóa file (file mồ côi dễ dọn hơn DB row mất file).
- Thêm `POST /v1/manage/media/cleanup?dryRun=true|false` scan refs trong config/content rồi xóa orphans.
- Giữ lưu trữ local disk (không migrate sang MinIO, thuộc S04).
- Export `MediaListItem` interface từ `media.service.ts`.

**Thay đổi file**:
- `apps/api/src/content/media.service.ts` – thêm `list()`, `deleteMedia()`, `cleanup()`
- `apps/api/src/content/content.controller.ts` – thêm 3 route mới

**Kết quả test**:
- API: 265/270 (5 fail pre-existing, không liên quan) ✅
- Typecheck: pass ✅

---

## S27 – Image picker trong Builder

**Ngày**: 2026-12-07

**Quyết định**:
- Thêm `MediaUrl` type (`^https?://`) vào `packages/schema/src/primitives.ts`.
- `logoUrl` trong `header`, `cta_oa` và `iconUrl` trong `quick_actions`, `benefits` đổi sang `MediaUrl`.
- `theme.logoUrl` trong `app-config.ts` giữ nguyên `ImageUrl` (URL CDN external, không phải ảnh nội bộ).
- Bỏ `logoUrl`/`iconUrl` khỏi `SKIP` set → hiện ra form Builder.
- Schema-form detect `pattern: "^https?"` → emit field type `'image'`.
- `fields.tsx` render `<ImagePickerField>` cho field type `'image'`.
- `ImagePickerField.tsx` mới: gọi `/api/proxy/manage/media` (proxy route có sẵn), modal grid ảnh, upload inline.
- Update test expectations trong `schema-form.spec.ts` và `builder.spec.ts` để reflect hành vi mới.

**Thay đổi file**:
- `packages/schema/src/primitives.ts`
- `packages/schema/src/blocks.ts`
- `apps/portal/lib/schema-form.ts` + `schema-form.spec.ts`
- `apps/portal/lib/builder.ts` + `builder.spec.ts`
- `apps/portal/components/builder/fields.tsx`
- `apps/portal/components/builder/ImagePickerField.tsx` (mới)

**Kết quả test**:
- Schema: 10/10 ✅
- Portal: 155/155 ✅
- Typecheck: pass ✅

---

## S16 – Zalo Mini App SDK bridge

**Ngày**: 2026-12-07

**Quyết định**:
- Tạo `apps/runtime/src/zmp.ts` làm thin bridge adapter.
- Detect `window.zmp` tại runtime (không import package `zmp-sdk`).
- Export `followOA(oaId?)`, `chatOA()`, `isInZalo()`.
- `followOA`/`chatOA` trả `{ ok: false, reason: 'not_in_zalo' }` khi không ở Zalo → `App.tsx` hiện toast.
- Không thay đổi behavior dev (toast vẫn hiện khi mở trên browser).
- Các nút chat OA trong service detail và account page đều dùng bridge.

**Thay đổi file**:
- `apps/runtime/src/zmp.ts` (mới)
- `apps/runtime/src/App.tsx` – import bridge, thêm `handleOALink()`

**Kết quả test**:
- Runtime: 32/32 ✅
- Typecheck: pass ✅

---

## S24 – RefreshLock interface

**Ngày**: 2026-12-07

**Quyết định**:
- Tách `RefreshLock` interface ra file `apps/portal/lib/refresh-lock.ts`.
- `InMemoryLock`: giữ hành vi `Map` hiện tại (backward compatible).
- `RedisLock`: stub constructor, throw ngay nếu ai cố dùng (tránh deploy nhầm).
- `createRefresher()` nhận tham số `lock?: RefreshLock` (default `new InMemoryLock()`).
- Chọn implementation qua `REFRESH_LOCK_BACKEND=memory|redis` env var qua `createRefreshLock()`.
- Không thay đổi behavior production.

**Thay đổi file**:
- `apps/portal/lib/refresh-lock.ts` (mới)
- `apps/portal/lib/bff.ts` – import và dùng `RefreshLock`

**Kết quả test**:
- Portal: 155/155 ✅
- Typecheck: pass ✅

---

## S19 – Cải thiện placeholder ảnh

**Ngày**: 2026-12-07

**Quyết định**:
- Thêm class `blk-media--empty` khi không có `src` trong component `<Media>`.
- CSS: `.blk-media--empty` dùng `linear-gradient(135deg, var(--blk-tint-2) 0%, var(--blk-surface) 100%)`.
- `.blk-media` base giữ `background: var(--blk-surface)` (ảnh đang load hoặc lỗi).
- `.blk-media__icon` thêm `opacity: 0.45` để icon không lấn át nội dung.
- Phân tách rõ trạng thái: ảnh có src (ẩn icon) vs không có src (gradient + icon mờ).

**Thay đổi file**:
- `packages/blocks/src/blocks.tsx` – thêm class `blk-media--empty`
- `packages/blocks/src/blocks.css` – CSS gradient và icon opacity

**Kết quả test**:
- Blocks: 20/20 ✅
- Typecheck: pass ✅

---

## S30 – Cải thiện layout chi tiết sản phẩm

**Ngày**: 2026-12-07

**Quyết định**:
- Thay counter `1/3` → dots indicator (`.blk-detail__dots` / `.blk-detail__dot`).
- Dot active scale 1.3×, transition 0.2s (pure CSS, không JS thêm).
- Thêm badge "Hết hàng" (`.blk-detail__badge--sold-out`) khi `product.stock === 0` hoặc variant đang chọn hết hàng.
- Thêm `stock?` vào `VariantData` và `ProductDetailData` trong `data.ts`.
- Thêm `soldOut: 'Hết hàng'` vào `CATALOG_COPY`.
- Variant chip hiện label "Hết hàng" nhỏ bên dưới giá khi `stock === 0`.

**Thay đổi file**:
- `packages/blocks/src/catalog.tsx` – dots, sold-out badge, variant chip
- `packages/blocks/src/blocks.css` – CSS dots + sold-out styles
- `packages/blocks/src/data.ts` – thêm `stock?` vào `VariantData` và `ProductDetailData`

**Kết quả test**:
- Blocks: 20/20 ✅
- Typecheck: pass ✅

---

## [S94] Sửa API dọn ảnh và xóa ảnh - 2026-12-07

**Vấn đề**
- `POST /v1/manage/media/cleanup` (thêm ở S23) đọc cột không tồn tại `apps.config`, `content_items.props` → luôn 500.
- `DELETE /v1/manage/media/:id` xóa được ảnh **đang dùng** ở thư viện ảnh sản phẩm, logo cửa hàng, bản nháp và bản đã phát hành (trả 204) → Mini App của khách mất ảnh không báo trước. Ảnh chính của sản phẩm thì vấp khóa ngoại → 500.
- Ba route media mới không có test nào.

**Giải pháp** (kế hoạch ở `proposal.md` mục S94)
- `MediaService.inUse(c, id)` + biểu thức `inUseSql()` dùng chung: ảnh còn được dùng nếu có ở `content_items` (ảnh chính hoặc trong `data`, gồm thư viện ảnh), `shop_profiles` (logo), `app_drafts` hoặc **bất kỳ** `app_releases`. Lấy từ câu kiểm đang đúng của `sample-images.service.ts`; service đó nay gọi `media.inUse()`, bỏ bản sao.
- `deleteMedia`: khóa dòng shop (như khi tải ảnh; role `saas_app` không có quyền UPDATE trên `media` nên không dùng được `SELECT … FOR UPDATE` trên bảng ảnh), không có → 404 `NOT_FOUND`, đang dùng → 409 `MEDIA_IN_USE`, ngược lại xóa dòng rồi xóa file.
- `cleanup`: khóa dòng shop, tìm ảnh rảnh; `dryRun` (mặc định) chỉ trả danh sách; `dryRun=false` xóa bằng một câu `DELETE … WHERE id = ANY($1) AND NOT <đang dùng>` rồi xóa file của đúng những dòng đã xóa.
- Không đổi schema DB, không thêm thư viện, không đổi route.

**Thay đổi file**
- `apps/api/src/content/media.service.ts` – `inUse()`, `inUseSql()`, `deleteMedia()`, `cleanup()` viết lại, lỗi `MEDIA_IN_USE`.
- `apps/api/src/templates/sample-images.service.ts` – dùng `media.inUse()` thay hàm `unused()` riêng.
- `apps/api/test/media-manage.int-spec.ts` (mới) – 15 test.

**Test** (viết trước khi sửa; Postgres test `saas_miniapp_test`, server chạy trong tiến trình qua Supertest)
- Liệt kê: chỉ thấy ảnh của shop mình, mới nhất trước.
- Xóa: ảnh rảnh → 204, mất khỏi danh sách, URL công khai 404; ảnh shop khác → 404 và ảnh đó còn nguyên (chéo tenant); mã sai → 400; STAFF → 403.
- Xóa ảnh đang dùng → 409 `MEDIA_IN_USE`, ảnh còn tải được: ảnh chính sản phẩm, thư viện ảnh, logo, bản nháp, bản đã phát hành dù bản nháp đã bỏ ảnh.
- Dọn: mặc định chỉ liệt kê đúng 1 ảnh rảnh trong 5 ảnh; `dryRun=false` xóa đúng ảnh đó, 4 ảnh đang dùng còn tải được; không đụng ảnh shop khác (chéo tenant); shop chưa có ảnh trả rỗng; STAFF → 403.

**Kết quả**
- Trước khi sửa (cùng bộ test): 8 fail / 7 pass — xóa ảnh đang dùng trả 204 (4 trường hợp) hoặc 500 (ảnh chính); dọn ảnh trả 500.
- Lần sửa đầu dùng `SELECT … FROM media FOR UPDATE` → 500 `permission denied for table media`; đổi sang khóa dòng shop.
- Sau khi sửa: `media-manage.int-spec.ts` 15/15, `sample-images.int-spec.ts` 7/7.
- Toàn bộ (`pnpm -r typecheck` sạch cả 5 gói; `pnpm -r test`): schema 10/10, blocks 20/20, **api 285/285** (36 suite, +15), runtime 32/32, portal 155/155 → **502/502**.
- API dev (`localhost:4100`) sau khi sửa: `/health/ready` `{"ok":true}`, gọi cleanup không đăng nhập → 401, log không có lỗi.
- **Đính chính 07/12 (tối):** ghi “tự nạp lại” ở trên là sai. `pnpm dev:api` chạy `ts-node src/main.ts`, không theo dõi file, nên API dev lúc đó vẫn chạy mã cũ; gọi cleanup có đăng nhập trên DB dev vẫn 500 `column "config" does not exist` cho tới khi khởi động lại API (S99). Sau khi khởi động lại: cleanup dryRun 201 (27 ảnh, 3 ảnh rảnh), xóa ảnh đang dùng 409. Kết quả test ở trên không bị ảnh hưởng (test tự dựng server).

**Còn lại**: Portal chưa có nút xóa/dọn ảnh (chưa có giao diện gọi hai route này). Lưu nháp không khóa dòng shop nên nếu lưu nháp dùng ảnh đúng lúc đang dọn thì vẫn có thể lọt (khóa ngoại chỉ chặn ảnh chính); rủi ro thấp vì dọn ảnh là thao tác tay của OWNER/ADMIN.

## [S95] Bổ sung test và bằng chứng cho S16, S19, S24, S27, S29, S30 - 2026-12-07

**Vấn đề**
- Đợt 07/12 sửa 6 mục này nhưng không thêm test nào (số test trước và sau bằng nhau), chưa xem trên trình duyệt, `task.md` chưa cập nhật (S95).
- Xem lại trong lúc viết test thì thấy thêm: hộp chọn ảnh của Builder (S27) gọi `fetch` thẳng nên **không gửi `x-merchant-id`** → API trả 400 `MERCHANT_REQUIRED`, hộp luôn báo “Không tải được danh sách ảnh”; hộp không có CSS (hiện chèn giữa form, không phải hộp nổi); nút xóa ảnh lồng trong nút chọn ảnh (HTML sai, trình đọc màn hình đọc lẫn); xóa ảnh đang dùng không hiện lý do 409. Kéo thả khối (S29) vẫn kéo được khi Builder đang khóa (`<fieldset disabled>` không chặn được thẻ `span` có listener của dnd-kit), tay kéo có `aria-hidden` dù nhận focus bàn phím.

**Giải pháp**
- Test cho phần logic có sẵn (không đổi mã): cầu nối Zalo `zmp.ts`, khóa làm mới token `refresh-lock.ts`, kiểm `MediaUrl`, ô ảnh trống và trang chi tiết sản phẩm.
- S27: viết lại `ImagePickerField.tsx` dùng `api()` kèm `merchantId` của shop đang chọn (`useShop()`), hiện thông báo lỗi của API (gồm 409 `MEDIA_IN_USE`), bỏ nút lồng nhau (ô ảnh là `div` chứa nút Chọn và nút Xóa ngang hàng), xóa hỏi lại ngay trong ô (Xóa ảnh / Giữ) thay `window.confirm`, Esc hoặc bấm nền để đóng, nút đóng dùng `IconButton` (thêm icon `close`). Thêm CSS `.modal*`, `.image-picker*` vào `globals.css`.
- S29: tách logic thả thành `reorderById(list, activeId, overId, locked)` trong `lib/builder.ts`; `BlockList` dùng hàm này và truyền `disabled` vào `useSortable`, nên khi đang lưu/phát hành không kéo được và không gọi lưu. Tay kéo bỏ `aria-hidden`, có `aria-label` “Kéo để đổi vị trí <khối>”.

**Thay đổi file**
- Test mới: `apps/runtime/src/zmp.spec.ts` (5), `apps/portal/lib/refresh-lock.spec.ts` (8), `packages/schema/src/primitives.spec.ts` (10).
- Test thêm: `packages/blocks/src/render.spec.tsx` (+4), `apps/portal/lib/schema-form.spec.ts` (+1), `apps/portal/lib/builder.spec.ts` (+4).
- Mã: `apps/portal/components/builder/ImagePickerField.tsx`, `IconButton.tsx`, `BlockList.tsx`, `apps/portal/lib/builder.ts`, `apps/portal/app/globals.css`.

**Test**
- S16 `zmp.spec.ts`: không có `window` hoặc không có SDK hoặc SDK thiếu hàm → `not_in_zalo`, `isInZalo()` false; có SDK → gọi `openOfficialAccountProfile({ id })` và `openChatScreen()`, trả `ok`; SDK báo lỗi (promise reject hoặc ném lỗi) → `sdk_error` kèm chi tiết, không ném ra ngoài.
- S24 `refresh-lock.spec.ts` (đồng hồ giả): `InMemoryLock` giữ kết quả đúng `ttl` sau khi xong rồi tự xóa; lỗi thì xóa ngay; `delete` chỉ xóa đúng khóa. `createRefreshLock()`: mặc định khóa trong bộ nhớ; `redis` thiếu `REDIS_URL` → lỗi rõ; `redis` có URL → lỗi “chưa implement” (không lặng lẽ quay về bộ nhớ). `createRefresher` dùng khóa truyền vào: có sẵn kết quả thì không gọi API; chưa có thì gọi đúng 1 lần và ghi khóa với `ttl`.
- S27 `primitives.spec.ts`: `MediaUrl` nhận http/https, từ chối `javascript:`, `data:`, đường dẫn tương đối, có khoảng trắng, rỗng, quá 2048 ký tự; `ImageUrl` vẫn chỉ https; logo khối Đầu trang nhận ảnh http của thư viện và từ chối `javascript:` (báo đúng đường dẫn `logoUrl`). `schema-form.spec.ts`: `header.logoUrl`, `cta_oa.logoUrl`, `benefits.items.iconUrl` sinh ô chọn ảnh.
- S19 + S30 `render.spec.tsx`: không có ảnh → `blk-media--empty` + icon, có ảnh → thẻ `img` đúng `src`; 3 ảnh → 3 chấm, chấm đầu đang chọn; 1 ảnh → không có chấm; tồn 0 → nhãn Hết hàng, còn hàng hoặc không có số tồn → không; biến thể tồn 0 có nhãn riêng, chọn biến thể đó thì nhãn Hết hàng hiện ở giá.
- S29 `builder.spec.ts`: kéo xuống/lên đúng chỗ thả; thả ra ngoài, thả tại chỗ, id lạ → trả **cùng** danh sách (không gọi lưu); đang khóa → không đổi; không sửa danh sách gốc.

**Kết quả**
- Lần chạy đầu: blocks 1 fail do test đếm nhầm (`blk-detail__dots` cũng khớp chuỗi `blk-detail__dot`), sửa cách đếm trong test; mã không đổi.
- `pnpm -r typecheck` sạch cả 5 gói. `pnpm -r test`: schema **20/20** (+10), blocks **24/24** (+4), api **285/285**, runtime **37/37** (+5), portal **168/168** (+13) → **534/534** (+32 so với 502).
- Browser pane (Portal local, tài khoản demo của `seed-demo.ts`, shop Luna Spa, khối Đầu trang → “Chọn ảnh…”):
  - Trước sửa: `GET /api/proxy/manage/media` → **400**; hộp chèn giữa form, hiện cùng lúc “Không tải được danh sách ảnh” và “Chưa có ảnh”.
  - Sau sửa: `GET` → **200**, hộp nổi trên nền mờ, lưới 27 ảnh, mỗi ô có nút xóa; 0 nút lồng trong nút (`.image-picker__item button button` = 0).
  - Xóa ảnh đang dùng (ảnh thứ 3, cleanup dryRun xác nhận không rảnh): hỏi “Xóa ảnh / Giữ” → `DELETE` **409**, hiện “Ảnh đang được dùng (sản phẩm, logo hoặc giao diện đã lưu/phát hành)…”, ảnh vẫn trong lưới.
  - Chọn ảnh đầu: hộp đóng, ô hiện ảnh xem trước + “Bỏ ảnh” / “Đổi ảnh”, `src` là URL `/v1/public/media/...`; bấm “Bỏ ảnh” trả về như cũ (không để thay đổi trong bản nháp demo).
  - Tay kéo hiện là nút “Kéo để đổi vị trí Banner (vị trí 2)”. Kéo bằng công cụ tự động (chuột giả lập và Space + mũi tên) **không kích hoạt** dnd-kit, thứ tự không đổi; chưa xác nhận được kéo thật.
  - Console: chỉ còn lỗi cũ trước khi sửa (400, 500 do API chạy mã cũ — S99) và 409 cố ý.

**Trạng thái từng mục**
- S19 xong: ô ảnh hiện ảnh thật khi shop đã tải ảnh, trống thì nền màu + icon (có test; demo hiện ảnh thật).
- S27 xong: chọn/đổi/bỏ ảnh trong khối chạy được trên Portal local. Phát sinh S97 (`MediaUrl` nhận mọi host).
- S16 chưa xong: cầu nối có test nhưng chưa thử trong Zalo (chờ App ID 0.2); phát sinh S100.
- S24 chưa xong: chỉ có giao diện khóa + khóa bộ nhớ; `RedisLock` chưa làm, `createRefreshLock()` chưa được `server.ts` dùng.
- S29 chưa xong: logic thả và khóa có test; còn chờ chủ dự án thử kéo bằng chuột/cảm ứng thật.
- S30 chưa xong: chấm ảnh và nhãn Hết hàng có test, nhưng chưa có số tồn ở đâu cả (S98) và chủ dự án chưa góp ý bố cục.

## [S99] API dev tự nạp lại khi sửa mã - 2026-12-07

**Vấn đề**
- `pnpm dev:api` chạy `ts-node src/main.ts`, không theo dõi file. Sau khi sửa S94, API dev vẫn chạy mã cũ và trả 500 cho tới khi khởi động lại bằng tay; dễ kết luận sai khi kiểm trên local.

**Giải pháp**
- Đổi script `dev` trong `apps/api/package.json` thành `node --watch-path=src --watch-path=../../packages/schema/src -r ts-node/register src/main.ts`. Dùng `--watch` có sẵn của Node 24, không thêm thư viện. Theo dõi cả `packages/schema/src` vì API nạp thẳng mã nguồn của gói này (`main: src/index.ts`).
- Không đổi mã chạy, không đổi production (Docker build riêng).

**Test**
- Không có test tự động (đây là script chạy local). Kiểm tay trên máy local.

**Kết quả**
- Khởi động lại API dev bằng script mới: `/health/ready` → `{"ok":true}`.
- `touch apps/api/src/main.ts` → log `Restarting 'src/main.ts'`, sau 6 giây `/health/ready` vẫn `{"ok":true}`.
- `touch packages/schema/src/primitives.ts` → log `Restarting` lần thứ hai, API vẫn chạy.
- `pnpm -r typecheck` sạch; `pnpm -r test` 534/534 (schema 20, blocks 24, api 285, runtime 37, portal 168).

## [S101] Một logo cửa hàng, mọi chỗ chọn ảnh dùng chung thư viện ảnh - 2026-12-07

**Vấn đề**
- Khối Đầu trang có hai nơi đặt logo: hộp “Logo thêm ở mục Thông tin cửa hàng” và ô “Logo cửa hàng” riêng của khối. Logo của khối đè logo hồ sơ nhưng hộp vẫn báo “Chưa có logo”.
- Mỗi chỗ thêm ảnh làm một kiểu: Builder dùng hộp thư viện ảnh, còn Thông tin cửa hàng và trang nội dung dùng ô chọn file.

**Quyết định của chủ dự án (07/12)**
- Giữ **logo cửa hàng** (lưu trong Thông tin cửa hàng) làm logo duy nhất. Dùng kiểu ô chọn ảnh cho mọi chỗ thêm ảnh và thư viện ảnh.

**Giải pháp** (proposal mục S101)
- `components/MediaLibrary.tsx` (mới): `MediaLibraryDialog` (tách từ `ImagePickerField`, tải được nhiều ảnh một lần), `ImagePicker` (một ảnh), `GalleryPicker` (nhiều ảnh, bỏ trùng, có giới hạn, hộp vẫn mở để chọn tiếp).
- `components/builder/ShopLogoField.tsx` (mới): ô “Logo cửa hàng” sửa thẳng logo hồ sơ (`PUT /manage/profile`), xong thì tải lại nội dung xem trước (context `ReloadBlockData` trong `Builder`). Chỉ OWNER/ADMIN và gói chưa khóa mới đổi được. Khối còn `logoUrl` riêng cũ thì báo và có nút “Dùng logo cửa hàng” (gỡ thuộc tính trong bản nháp).
- `BlockEditor`: khối Đầu trang và khối OA hiện `ShopLogoField`. `schema-form`: bỏ `logoUrl` khỏi form 2 khối này. `block-source`: bỏ hộp chỉ sang Thông tin cửa hàng của khối Đầu trang. Tab Màu sắc dùng `ShopLogoField` thay liên kết.
- `ShopProfile`: logo dùng `ImagePicker`. `ContentManager`: ảnh chính dùng `ImagePicker`, ảnh thêm dùng `GalleryPicker`; bỏ hai hàm tải file riêng.
- Hàm thuần `lib/media-pick.ts`: `addToGallery`, `profileWithLogo`.
- Không đổi API, DB, schema, runtime (runtime vẫn ưu tiên `logoUrl` của khối nếu bản đã phát hành còn giữ).

**Test** (viết trước, lần chạy đầu 3 fail vì chưa có mã)
- `media-pick.spec.ts` (6): thêm ảnh không sửa danh sách cũ; ảnh trùng không thêm; đủ giới hạn không thêm; đổi logo giữ thông tin khác và bỏ `logoUrl` chỉ đọc; bỏ logo xóa `logoId`; hồ sơ trống vẫn đặt được logo.
- Sửa `schema-form.spec.ts`: form khối Đầu trang và khối OA không còn ô `logoUrl`. Sửa `block-source.spec.ts`: khối Đầu trang không còn hộp chỉ sang Thông tin cửa hàng.
- Lần chạy thứ hai: 1 fail ở test “không còn nhãn thừa” (`PROP_LABELS.logoUrl` không còn dùng), đã bỏ nhãn đó.

**Kết quả**
- `pnpm -r typecheck` sạch. `pnpm -r test`: schema 20, blocks 24, api 285, runtime 37, portal **174** (+6) → **540/540**.
- Browser pane (Portal local):
  - Shop Nắng Spa (shop của chủ dự án), khối Đầu trang: còn một ô “Logo cửa hàng”, không còn hộp cũ; hiện cảnh báo vì khối còn logo riêng cũ. **Không bấm gì** trên shop này.
  - Shop demo Luna Spa: khối Đầu trang chỉ còn 1 ô ảnh, không cảnh báo. Chọn ảnh → `PUT /manage/profile` 200, hiện “Đã lưu logo cửa hàng.”; Mini App thật (`localhost:5173`, bản đang chạy) hiện logo mới ngay, không cần Xuất bản. Bấm “Bỏ ảnh” → hồ sơ về `{}` như trước.
  - Đứng yên 5 giây: 0 request (không có vòng gọi lại API).
  - Thông tin cửa hàng: ô Logo là “Chọn ảnh…”.
  - Sản phẩm “Sữa rửa mặt dịu nhẹ” (2 ảnh thêm): chọn thêm 2 ảnh → “Ảnh thêm (4/5)”, bấm lại ảnh đã chọn không thêm trùng; bấm Hủy, API vẫn trả 2 ảnh (không lưu).
  - Console không có lỗi mới. Đã trả shop đang chọn về Nắng Spa.

**Còn lại**
- Shop Nắng Spa còn logo riêng trong khối Đầu trang (bản nháp); chủ dự án bấm “Dùng logo cửa hàng” rồi Xuất bản nếu muốn dùng logo hồ sơ.
- Ảnh biểu tượng của khối Thao tác nhanh và Cam kết vẫn lưu trong khối (đúng ý: đây là ảnh của từng nút, không phải logo).

## [S96] Sửa quy tắc `.kiro` cho khớp mã - 2026-12-07

**Vấn đề**
- 4 file quy tắc trong `.kiro/` mô tả sai mã: Vitest và `*.test.ts` (thật: Jest, `*.spec.ts`), DB test SQLite (thật: Postgres), decorator `@IpLimiter(...)` (thật: lớp dùng trong service), Redis/`requestId`/cảnh báo 5xx như đã có (thật: chưa có), `SKIP` gồm `logoUrl`, `iconUrl` (thật: chỉ `style`). `CLAUDE.md` không trỏ tới `.kiro/`.

**Quyết định của chủ dự án (07/12)**: sửa quy tắc cho khớp mã. Ngoài ra dùng `ARCHITECTURE_TEMPLATE.md` làm khung cấu trúc thư mục.

**Giải pháp**
- Đối chiếu từng câu với mã (`jest.config.js` của API, `test/helpers.ts`, `common/*.ts`, migration `001_core.sql`, `schema-form.ts`, CSS 3 app) rồi sửa:
  - `test_rules.md`: viết lại (Jest cả 5 gói, nơi đặt test từng gói, `TEST_DATABASE_URL`, test chéo tenant + quyền, test trước khi sửa, lệnh chạy một file integration).
  - `backend_sys.md`: thư mục migration, UUID v7 ở application, cấu trúc `src/<feature>` + `test/`, helper lỗi thật (`badRequest`, `notFound`, `assertUuid`, `ApiError`), giới hạn tần suất bằng `publicRateLimit`/`IpLimiter`, media + 409 `MEDIA_IN_USE`, log/cache ghi “chưa có”.
  - `agents.md`: tên gói, migration, nhóm route, `api()` + `merchantId`, chỉ giỏ hàng ở localStorage, phân vai 3 file ghi chép, agent Kiro ↔ Claude Code, commit theo `CLAUDE.md`, checklist thêm chéo tenant và kiểm trên trình duyệt.
  - `design_rules.md`: biến CSS của Portal, icon Portal ở `IconButton` (còn 5 file SVG viết thẳng là nợ), ảnh qua `MediaLibrary`, logo qua `ShopLogoField`, `SKIP`/`omit`, `aria-describedby` và một `!important` cũ ghi là nợ.
- `CLAUDE.md`: trỏ tới 4 file `.kiro/`, `ARCHITECTURE_TEMPLATE.md`, kế hoạch `docs/ke-hoach-cau-truc-thu-muc.md`; phân vai 3 file ghi chép; bước 1 quy trình thêm `proposal.md`.
- Lần sửa đầu ghi nhầm “UUID sinh trong DB”; kiểm lại (`uuid PRIMARY KEY` không default, 15 chỗ gọi `uuidv7()`) rồi sửa đúng.

**Test**
- Task tài liệu: rà nội dung với mã. `grep "Vitest|vi.mock|IpLimiter({|.test.ts"` trong `.kiro/` và `CLAUDE.md`: không còn (chỉ còn câu “Không dùng SQLite”, cố ý).

**Kết quả**
- 4 file `.kiro/` và `CLAUDE.md` khớp mã ngày 07/12. Không đổi mã nên không chạy lại test (lần chạy gần nhất: 540/540, mục [S101]).

## [S103] Khảo sát cấu trúc thư mục theo `ARCHITECTURE_TEMPLATE.md` - 2026-12-07

**Vấn đề**: chủ dự án đưa khung cấu trúc thư mục chung; cần đối chiếu dự án và đề xuất cách sắp xếp (mục 8 của khung: chưa duyệt thì không di chuyển file).

**Giải pháp**: khảo sát chỉ đọc (thư mục độ sâu 3, cấu hình build, controller, `lib/` của Portal), viết `docs/ke-hoach-cau-truc-thu-muc.md`: bảng đối chiếu, phần khung không áp dụng (Go, mobile, ba repo), 8 chỗ lệch, kế hoạch 7 bước (0–6), 5 quyết định cần chủ dự án.

**Test**: không có (chưa đổi mã). Số liệu trong kế hoạch đếm lại bằng lệnh (`components/*.tsx` = 29, `lib/` = 38 file mã + 31 file test, controller gọi `DbService` = 3).

**Kết quả (khảo sát)**: kế hoạch 7 bước, chờ duyệt.

**Cập nhật 07/12 – bước 1 và 2.** Chủ dự án: “Các file không cần thiết có thể remove/gộp file cho đúng cấu trúc ARCHITECTURE_TEMPLATE.md”.
- Chuyển: `Phan-tich-ky-thuat-va-ke-hoach-SaaS-MiniApp.md` → `docs/01-phan-tich-ky-thuat.md`; `Ke-hoach-xay-dung-tung-buoc.md` → `docs/08-ke-hoach-tung-buoc.md`; `images/` → `docs/images/`; `san-pham.csv` → `docs/mau/san-pham.csv` (file mẫu nhập CSV, giữ lại chứ không xóa).
- Xóa: `.DS_Store` (rác macOS, đã có trong `.gitignore`). Bỏ dòng `images` thừa trong `.dockerignore` (đã có `docs`).
- Tạo: `PROJECT_STRUCTURE.md` (bản đồ thư mục + “đặt file mới ở đâu”), `docs/README.md` (việc gì đọc file nào).
- Sửa liên kết: `CLAUDE.md`, `task.md` (dòng tài liệu), `docs/08-ke-hoach-tung-buoc.md`, bảng đối chiếu trong `docs/ke-hoach-cau-truc-thu-muc.md`. Nhắc tên file cũ trong các mục lịch sử của `task.md`/`decision.md` giữ nguyên vì là ghi chép đã qua.
- Không gộp `task.md`/`proposal.md`/`decision.md`: `CLAUDE.md` quy định 3 vai riêng. Giữ `README.md` gốc (chạy local + API), `ARCHITECTURE_TEMPLATE.md` ở gốc.
- **Test**: script kiểm mọi liên kết tương đối trong 8 file tài liệu: 0 hỏng. `pnpm typecheck` sạch. `pnpm test` 540/540 (schema 20, blocks 24, api 285, runtime 37, portal 174). Dockerfile không COPY file nào đã chuyển.
- **Chưa làm**: bước 3 (chuyển truy vấn DB khỏi `profile`, `setup`, `public` controller), bước 4 (Portal `features/<feature>/`), bước 5–6 (sau pilot).

**Cập nhật 07/12 – bước 3.** Chủ dự án: “Làm bước 3”. Kế hoạch ở `proposal.md` (S103 bước 3).
- **Vấn đề**: `profile`, `setup`, `public` controller gọi `DbService` và viết SQL trong handler.
- **Giải pháp**: chuyển nguyên SQL, validate Zod, mã lỗi sang `profile/profile.service.ts` (`get`, `put`), `setup/setup.service.ts` (`status`, `setVisibility`), `public/launch.service.ts` (`published`, `draft` gồm kiểm mã xem thử). Controller chỉ còn guard/vai trò, kiểm `merchantId` và gọi service. Đăng ký 3 service trong `app.module.ts`. Không đổi route, SQL, quyền, định dạng phản hồi.
- **Test**: viết trước `apps/api/src/common/controller-layering.spec.ts` (mọi `*.controller.ts` không được nhắc `DbService`): đỏ với đúng 3 file, xanh sau khi sửa. Hành vi giữ nguyên qua integration có sẵn: `profile`, `setup`, `preview-qr`, `tenant-isolation` (chéo tenant), `app-config-lifecycle`, `media-manage` đều PASS. `pnpm typecheck` sạch; `pnpm test` 542/542 (schema 20, blocks 24, api 287, runtime 37, portal 174). Dev API tự nạp lại: `miniapp-launch` shop demo 200, `preview=sai` 401 `PREVIEW_EXPIRED`, `/manage/profile` không token 401.
- **Kết quả**: không còn controller nào truy vấn DB trực tiếp; test chặn giữ quy tắc này về sau. Còn bước 4 (Portal `features/<feature>/`).

**Cập nhật 07/12 – bước 4.** Chủ dự án: “Làm bước 4”. Kế hoạch ở `proposal.md` (S103 bước 4).
- **Vấn đề**: Portal để phẳng `components/` (29 file) và `lib/` (38 file mã) theo lớp.
- **Giải pháp**: `apps/portal/features/<feature>/{components,lib}` cho 15 nhóm: alerts, auth, bookings, builder (ứng với API `apps`, giữ tên trùng route `/builder`), content, entitlements, orders, overview (trang Tổng quan, chỉ ghép), payments, platform, profile, setup, templates, wallet. Dùng chung: `components/ui/` (ui, PasswordInput, ColorField, IconButton, MediaLibrary, ProductBrand), `components/layout/Shell.tsx`, `lib/` (client, bff, server, refresh-lock, csp, env-check, session-keys, dirty, useUnsaved, issues, forms, color, media-pick). Đổi tên: `templates/PhonePreview.tsx` → `TemplatePhone.tsx` (trùng tên với PhonePreview của builder); `lib/payments.spec.ts` → `features/orders/lib/payment-badge.spec.ts` (thực chất test `orders.ts`). `tsconfig.json` thêm `features`; `jest.config.js` thêm `features/**/*.spec.ts`. Không đổi mã chạy.
- **Cách làm**: script ngoài repo (bảng chuyển + giải từng import tương đối theo file đích rồi tính lại đường dẫn) chạy lần lượt 15 nhóm; sau mỗi nhóm `tsc --noEmit` sạch và jest Portal giữ đủ 174 test cũ.
- **Test**: viết trước `apps/portal/lib/structure.spec.ts` (gốc `components/` chỉ còn `ui/`, `layout/`; mỗi feature chỉ có `components/`, `lib/`): đỏ 2/2 trước, xanh sau nhóm cuối. `pnpm typecheck` sạch; `pnpm test` 544/544 (schema 20, blocks 24, api 287, runtime 37, portal 176). Khởi động lại Portal dev: 19 route trả 200, không lỗi thiếu module; mở thật Tổng quan, Giao diện (Builder), Sản phẩm, Kho mẫu, Thông tin cửa hàng + hộp thư viện ảnh (chỉ mở/đóng, không sửa dữ liệu Nắng Spa). Lỗi console còn lại đều là “from an earlier page load” của server cũ lúc đang chuyển file.
- **Quy tắc cập nhật**: `.kiro/agents.md` (cách chia Portal), `.kiro/design_rules.md` (đường dẫn IconButton, MediaLibrary), `.kiro/test_rules.md` (testMatch Portal), `PROJECT_STRUCTURE.md`, `docs/ke-hoach-cau-truc-thu-muc.md`.
- **Kết quả**: S103 đóng (bước 1–4). Bước 5 (`openapi.yaml`) và 6 (đổi định dạng phản hồi) để sau pilot. Import chéo còn lại ghi S104. Chưa chạy `next build` (dev server và tsc đã biên dịch mọi route).

## [S105] Gốc dự án theo cấu trúc `saas-*` - 2026-12-08

**Vấn đề**: chủ dự án muốn gốc gồm `saas-portal` (web), `saas-apps` (Zalo Mini App), `saas-api`, `saas-infra`, `saas-docs` (tài liệu chia nhỏ theo mẫu `mẫu-docs/`). Chốt thêm `saas-shared/` cho `@saas/schema`, `@saas/blocks`; giữ một repo, một pnpm workspace. Kế hoạch: `proposal.md` (S105).

**Giải pháp**:
- Chuyển thư mục: `apps/api` → `saas-api`, `apps/portal` → `saas-portal`, `apps/runtime` → `saas-apps` (tên gói vẫn `runtime`), `packages/{schema,blocks}` → `saas-shared/{schema,blocks}`, `infra` → `saas-infra`, `docs` → `saas-docs`. Bản `tar` trước khi chuyển và lockfile cũ lưu ở scratchpad.
- Sửa chỗ đổi độ sâu: `pnpm-workspace.yaml`; `tsconfig.json` của 3 app (`../tsconfig.base.json`); lệnh `dev` của API (`--watch-path=../saas-shared/schema/src`); `outputFileTracingRoot` của Portal. `pnpm install --offline`: lockfile chỉ đổi tên importer, không đổi phiên bản.
- Hạ tầng: Dockerfile (`COPY saas-shared/…`, `saas-<x>`, Portal `CMD node saas-portal/server.js`), `deploy/compose.yml` (`dockerfile: saas-infra/docker/…`, tên project `saas-miniapp` giữ nguyên), `env.example`, `deploy/README.md` thêm mục “Chuyển từ `infra/` sang `saas-infra/`”. `.gitignore`, `.dockerignore`, `.env.example` đổi đường dẫn. VPS không đụng tới.
- Tài liệu `saas-docs/` phẳng: `README.md` (việc gì đọc file nào, mỗi sự thật một chỗ, mốc T1–T6), `AGENTS.md`, `01-product`, `02-rules` (BR-xxx), `03-data-model` (bảng/RLS sinh từ 23 migration), `04-architecture`, `05-api` (83 route sinh từ decorator), `06-ui-web`, `ui-mobile`, `07-runbook`, `08-ke-hoach`, `decisions.md` (ADR-001 nguyên văn + ADR-002 cấu trúc thư mục), `open-questions.md`. Xóa 3 file cũ và `adr/` sau khi script so nội dung xác nhận đã chuyển đủ (bản cũ có trong `tar`).
- Gốc: `README.md` rút gọn; `PROJECT_STRUCTURE.md` vẽ lại; `CLAUDE.md`, `.kiro/*.md` đổi đường dẫn. Các mục lịch sử trong `task.md`/`decision.md` giữ chữ cũ.
- Sửa kèm: thông báo lỗi trong `saas-api/src/main.ts` trỏ `infra/postgres` (sai từ trước) → `saas-infra/deploy/postgres`.

**Test**:
- `pnpm typecheck` sạch; `pnpm test` 544/544 (schema 20, blocks 24, api 287, runtime 37, portal 176), gồm test chặn `controller-layering` và `structure.spec`.
- Script quét import tương đối ra ngoài gói: chỉ còn watch-path của API (tồn tại). Mọi đường `COPY` và `dockerfile:` trong `saas-infra` tồn tại (0 thiếu).
- Link tương đối trong file md (gốc, `saas-docs`, `.kiro`, `saas-infra`): 72 link, 0 hỏng.
- Dev server khởi động lại: API `miniapp-launch` 200, `/health/ready` 200; Portal 19 route 200, `/api/proxy/manage/setup` 200, Builder mở được; Mini App `?merchantId=<Luna Spa demo>` hiện đủ trang chủ.
- Chưa build Docker image (Docker không chạy trên máy).

**Kết quả**: gốc dự án theo đúng cấu trúc `saas-*`, hành vi không đổi. Lần triển khai sau cần chuyển `.env` và `backups/` trên máy chủ sang `saas-infra/deploy/` (hướng dẫn trong `saas-infra/deploy/README.md`).

## [S106] Viết lại `saas-docs/` theo khuôn `mẫu-docs/` (CardFlow) - 2026-12-08

**Vấn đề**: tài liệu trong `saas-docs/` phần lớn chuyển nguyên từ bản phân tích 03/12, thiếu chi tiết theo mã hiện tại; không có khối "đọc file này khi", không có điều kiện "Xong khi" cho từng mốc; chủ dự án muốn viết lại giống bộ tài liệu CardFlow trong `mẫu-docs/`.

**Giải pháp** (chỉ tài liệu, không sửa mã; viết lần lượt từng file, mỗi file chỉ đọc phần mã nó cần):
- Mọi file mở đầu bằng khối **Đọc file này khi / Nguồn sự thật cho / Không chứa**.
- `01-product` (chân dung, nhóm người dùng, phạm vi "không làm", rủi ro; giữ phân tích đối thủ và nghiên cứu người dùng thành Phụ lục A, B), `02-rules` (sửa BR-002, BR-037, BR-063, BR-066 cho khớp mã), `03-data-model` mới (từng bảng theo migration, RLS, grant, hàm SECURITY DEFINER và mã lỗi), `04-architecture` (đường đi request, bảng guard, đa tenant, việc nền, lệch so với thiết kế 03/12; thiết kế gốc thành phụ lục), `05-api` (bảng 83 route sinh từ decorator, cột "Ai gọi" và "Guard", bảng mã lỗi), `06-ui-web`, `ui-mobile`, `07-runbook` (lệnh, env, giả lập SePay, sự cố).
- Mốc: `08-pilot.md` (T1–T6, mỗi mốc có Việc phải làm và Xong khi), `09-sau-pilot.md` (điều kiện lên Production P1–P10, nợ kỹ thuật, tồn kho S98, tính năng sau ra mắt); `08-ke-hoach.md` đổi tên thành `10-ke-hoach-goc.md`, đánh dấu là tài liệu lịch sử.
- `decisions.md` có bảng ADR (nội dung ADR-001, ADR-002 giữ nguyên); `open-questions.md` xếp theo mức chặn, thêm Q08–Q12 (trước đó Q08, Q10, Q11 được nhắc ở nhiều file nhưng chưa định nghĩa).
- Sửa quy tắc lệch mã: `.kiro/backend_sys.md` giới hạn trang công khai 600 → 1200/phút/IP, bỏ câu "đổi qua biến môi trường" (S107).

**Test**:
- Kiểm link tương đối và anchor trong 23 file md (`saas-docs`, `.kiro`, README, PROJECT_STRUCTURE, CLAUDE.md): 0 hỏng.
- Bảng route trong `05-api.md` sinh bằng script từ `@Controller`/`@Get|Post|Put|Patch|Delete`: 83 route, khớp số đếm trong mã.
- Đối chiếu tay với mã các chỗ dễ sai: mã trả về của quên mật khẩu (202), đăng xuất (204), body nhập CSV `{csv, apply}`, dạng `auth/me` và `miniapp-launch`, `topupCode: null` khi chưa xác minh email, nhãn trạng thái đơn và lịch trong Portal.
- Không chạy typecheck/test vì không đổi mã.

**Kết quả**: `saas-docs/` gồm 15 file (~3.200 dòng), mỗi sự thật một chỗ. Vài dòng trong mục "Sự cố thường gặp" của `07-runbook.md` dựa trên hành vi đã gặp chứ chưa tái hiện lại riêng; đoán không chắc thì đã bỏ.

## [T5] 2FA bắt buộc với chủ shop và quản lý thành viên (S15, S14) - 2026-12-08

**Vấn đề**: chủ shop chỉ có mật khẩu; lộ mật khẩu là mất cả tài khoản nhận tiền và cửa hàng (S15). Không có cách mời người khác vào shop; thành viên chỉ thêm được bằng script, không đổi vai trò hay gỡ được, và không có gì chặn shop mất chủ cuối cùng (S14).

**Giải pháp**:
- DB (migration `024_two_factor_members.sql`): cột TOTP trên `users` (khóa đã bật và khóa chờ đều mã hóa `SecretBox`, HKDF `totp-secret-v1`; `totp_last_step` chặn dùng lại mã); `recovery_codes` (băm SHA-256); `merchant_invites` có RLS `merchant_isolation`, tra theo mã qua hàm SECURITY DEFINER `invite_by_token`; `security_events` chỉ cấp SELECT, INSERT cho `saas_app`.
- 2FA (`auth/totp.ts` sao chép có chọn lọc từ PNTicket, `TwoFactorService`): setup → enable (mật khẩu + mã, trả 8 mã khôi phục, thu hồi phiên khác, gửi thư) → disable / tạo lại mã (mật khẩu + mã). Đăng nhập: thiếu mã `401 OTP_REQUIRED` (không tính sai), mã sai `401 INVALID_OTP` (tính như sai mật khẩu).
- Bắt buộc với OWNER: `AuthGuard` trả `403 TWO_FACTOR_SETUP_REQUIRED` với mọi request ghi của OWNER chưa bật 2FA; vẫn xem được. Bật bằng `AuthOptions.requireOwnerTwoFactor` (mặc định bật; test tắt, trừ test 2FA).
- Thành viên (`MembersService`, `v1/manage/members`): mời (ADMIN chỉ mời STAFF; 7 ngày; tối đa 20 lời mời chờ; mời lại thì hủy lời mời cũ; gửi thư lỗi thì hủy lời mời), thu hồi, đổi vai trò (OWNER), gỡ hoặc tự rời. Khóa dòng thành viên `FOR UPDATE` rồi mới kiểm `LAST_OWNER`. Nhận lời mời: email phải trùng; đăng ký kèm `inviteToken` không tạo shop mới, email coi như đã xác minh.
- Portal: `/account` (QR + khóa nhập tay, mã khôi phục), `/members` (mời, bảng thành viên, lời mời chờ, nhật ký), `/invite` (xóa mã khỏi thanh địa chỉ; nhận, đăng nhập có bước mã, hoặc đăng ký), ô mã ở `/login`, dải nhắc 2FA cho OWNER và `canEdit` tắt khi chưa bật. `qrModel` chuyển lên `lib/qr.ts` để Builder và 2FA dùng chung.
- Tài liệu: BR-070…BR-072 (`02-rules.md`), bảng mới (`03-data-model.md`, migration tiếp theo 025), 12 route và 12 mã lỗi (`05-api.md`, nay 95 route), 3 trang (`06-ui-web.md`), runbook (2FA cho tài khoản demo, Node đúng bản), `08-pilot.md` đánh T5 xong.

**Test**:
- Node 24 (`.nvmrc`): `pnpm typecheck` sạch cả 5 gói; `pnpm test` 572/572 (schema 20, blocks 24, api 312, runtime 37, portal 179). Mới: `totp.spec` 5 (vector RFC), `two-factor.int-spec` 9, `members.int-spec` 11 (có chéo tenant: shop A không xem, mời, đổi, gỡ, thu hồi được gì của shop B; RLS: role ứng dụng ở ngữ cảnh A không đọc lời mời, nhật ký của B; hai yêu cầu hạ OWNER song song vẫn còn một OWNER), `members.spec` và `bff.spec` ở Portal.
- Chạy bằng Node 26 Homebrew thì 5 test `sample-images` đỏ do `zlib` nén khác, không liên quan T5 (S108).
- Browser pane (API `MAIL_LOG=1`, DB dev, tài khoản thử `*@test.local`): OWNER mới thấy dải nhắc 2FA; bật ở `/account` (mã tính từ khóa), nhận 8 mã khôi phục; mời STAFF ở `/members`, lấy link trong log; đăng xuất, mở link → đăng ký → vào đúng shop vai trò STAFF, không có dải nhắc xác minh email; đăng nhập lại OWNER → hiện ô mã → nhập mã → vào được; `/members` hiện 2 thành viên (Đã bật / Chưa bật), nhật ký có "mời" và "nhận lời mời".

**Kết quả**: T5 xong. Shop thật cần SMTP nền tảng (Q11) để gửi thư mời. Mở mới: S108 (test phụ thuộc bản Node), S109 (import chéo feature, cùng S104), S110 (STAFF chưa tự rời được trên Portal).

## [S110] STAFF tự rời cửa hàng trên Portal - 2026-12-08

**Vấn đề**: API cho mọi vai trò tự rời shop (`DELETE v1/manage/members/:userId` với chính mình, BR-072), nhưng màn Thành viên của STAFF chỉ có câu báo, không có nút. Màn còn gọi `GET /members` và `/members/events` rồi nhận 403. Rời shop cuối cùng thì Portal chỉ báo "Tài khoản chưa thuộc cửa hàng nào", không có lối đi tiếp.

**Giải pháp**: `features/members/components/Members.tsx`: STAFF không gọi API danh sách; thêm khối "Rời cửa hàng" (hỏi lại, lỗi hiện bằng `ErrorBox`, xong thì về `/`). `components/layout/Shell.tsx`: câu báo không còn shop có liên kết "Tạo cửa hàng từ Kho mẫu" và gợi ý nhờ chủ shop mời lại. `06-ui-web.md` cập nhật.

**Test**: Portal typecheck sạch, test 179/179. Browser pane với tài khoản STAFF thử (mật khẩu đặt lại qua luồng quên mật khẩu, `MAIL_LOG=1`): `/members` hiện khối Rời cửa hàng, không có request `members` nào bị 403; bấm rời → về `/`, ô Cửa hàng trống, câu báo có liên kết `/mau`.

**Kết quả**: S110 xong. Không đổi API.

## [T6] Bản nháp Điều khoản dịch vụ và Chính sách dữ liệu (9.3, S36) - 2026-12-08

**Vấn đề**: chủ dự án chốt chỉ phát hành trong Zalo (~15/12). Mini App thu họ tên, SĐT, địa chỉ khách nhưng chưa có chính sách dữ liệu (Nghị định 13/2023); chủ shop đăng ký không thấy điều khoản nào. Zalo cấm điều hướng ra website ngoài, nên Mini App không thể chỉ để một liên kết.

**Giải pháp**:
- Một nguồn văn bản `saas-shared/schema/src/legal.ts`: `TERMS` (chủ shop: dịch vụ, tài khoản và 2FA, trách nhiệm hàng hóa, tiền đi thẳng tới shop, gói và Credit, dữ liệu, chấm dứt, giới hạn trách nhiệm) và `PRIVACY` (khách: bên kiểm soát là shop, bên xử lý là nền tảng; dữ liệu thu, mục đích, ai xem được, nơi lưu, sao lưu 14 ngày, quyền theo NĐ 13, bảo vệ). Cả hai `draft: true`, có dòng "Bản nháp — chưa có giá trị pháp lý". Chỉ mô tả điều mã đang làm; chỗ chưa có quyết định để trong `[ngoặc vuông]`.
- Portal: trang công khai `/dieu-khoan`, `/chinh-sach-du-lieu` (`components/ui/LegalPage.tsx`); `LegalNotice` dưới nút ở 3 form đăng ký (`/login` chế độ đăng ký, tạo shop từ Kho mẫu, đăng ký từ lời mời).
- Mini App: màn `privacy` (`PrivacyScreen.tsx`) hiện văn bản ngay trong app; mục "Chính sách dữ liệu" ở trang Cá nhân; liên kết dưới câu "Họ tên, số điện thoại… được gửi cho cửa hàng" ở màn Đặt hàng và Đặt lịch.
- Tài liệu: `06-ui-web.md`, `ui-mobile.md`, `08-pilot.md` (T6 chờ duyệt). Ghi quyết định "chỉ phát hành trong Zalo" vào `task.md`, `08-pilot.md`, `open-questions.md` (Q08 nay chặn ngày phát hành).

**Test**:
- Node 24: typecheck 5 gói sạch; test 576/576 (schema 24 gồm 4 test mới `legal.spec`: bản nháp, mục không trùng, đủ các quyền chính, không có URL ra ngoài; blocks 24; api 312; runtime 37; portal 179).
- Browser pane: Mini App Luna Spa (khung 375×812) → Cá nhân → Chính sách dữ liệu hiện đủ, có dòng bản nháp; màn Đặt lịch có liên kết, mở rồi quay lại vẫn giữ tên đã nhập. Portal `/dieu-khoan`, `/chinh-sach-du-lieu`, `/login`, `/mau/spa/tao`, `/invite` trả 200; câu đồng ý hiện ở form đăng ký và tạo shop.

**Kết quả**: phần việc của mình trong T6 xong; T6 còn chờ chủ dự án hoặc luật sư duyệt và điền chỗ `[…]`. Màn mới của Mini App phải có trong bản nộp Zalo. Mở mới: S111 (chưa lưu việc chủ shop đồng ý), S112 (chưa có màn xin đồng ý riêng ở Mini App).

## [S16/S100] T4 phần trước App ID: `zmp-sdk` thật, mã Zalo OA, nút back - 2026-12-08

**Vấn đề**: Mini App chỉ chạy trên trình duyệt. Nút Quan tâm/Chat OA gọi `window.zmp` không có mã OA và báo sai câu khi lỗi (S100). Nút back của Zalo đi theo lịch sử trình duyệt mà app không ghi lịch sử, nên bấm back ở màn con là thoát app (S16). Release chỉ trong Zalo (khoảng 15/12) nên phần này phải sẵn trước khi có App ID.

**Giải pháp** (kế hoạch ở `proposal.md` "Proposal – T4 phần làm trước App ID"):
- `saas-apps`: thêm `zmp-sdk@2.54.0` (đọc mã gói: `followOA({id})`, `openChat({type:'oa',id})`, nhận Zalo qua user agent). `zmp.ts` viết lại: ngoài Zalo không tải SDK; thiếu hoặc sai mã OA thì báo `no_oa`; SDK lỗi thì `sdk_error`; `oaMessage` đổi kết quả thành câu tiếng Việt.
- `history.ts` (mới): khi ở màn con giữ một mục lịch sử; `popstate` thì lùi một màn trong app; về trang chủ bằng nút trong app thì gỡ mục đó và bỏ qua `popstate` do mình gây ra.
- `App.tsx`: truyền `profile.zaloOaId` vào nút OA (trang chủ, Cá nhân, đơn, lịch hẹn); nối guard; mã shop lấy `?merchantId=` rồi tới `VITE_MERCHANT_ID` (ADR-001 D1b).
- `@saas/schema`: `ZaloOaId` (5–25 chữ số), thêm `zaloOaId` vào `ShopProfile`; `@saas/blocks` thêm trường vào kiểu profile. Lưu trong `shop_profiles.data` (jsonb) nên không cần migration; Public API trả nguyên trường.
- Portal `/profile`: ô "Mã Zalo OA" kèm gợi ý.
- Docs: `ui-mobile.md` §5–6, `06-ui-web.md` §11, `03-data-model.md`, `08-pilot.md` T4.

**Test**:
- Node 24: typecheck 5 gói sạch; test 582/582 (schema 24, blocks 24, api 312, runtime 42 gồm `zmp.spec` 6 và `history.spec` 4, portal 180 gồm test mã OA). Test tích hợp `profile.int-spec` thêm mã OA lưu và trả qua Public API, từ chối URL; chạy cùng `tenant-isolation`: qua.
- Browser pane, Mini App Luna Spa: bấm Quan tâm ngoài Zalo hiện "Mở Mini App trong Zalo để quan tâm OA của cửa hàng."; mở Ưu đãi rồi `history.back()` thì về trang chủ, không rời app; mở/lùi bằng nút trong app 3 lần, `history.length` giữ 3, về trang chủ `history.state` là null.
- Chưa bấm thử ô mã OA trên Portal: tài khoản chủ shop demo cần mã 2FA mà phiên này không lưu. Phần lưu được kiểm bằng test đơn vị và test tích hợp ở trên.

**Kết quả**: phần trước App ID của T4 xong. S16 và S100 còn mở tới khi thử bản Testing trên Android và iPhone (cần Q08 và mã OA thật).

## [S92/S113] Triển khai bản 08/12 lên VPS dùng chung, tách SaaS khỏi mạng PNTicket - 2026-12-08

**Vấn đề**: VPS `157.10.200.117` vẫn chạy bản 06/12 (thiếu T5, T6, zmp-sdk, migration 024). Chủ dự án muốn tách Caddy khỏi PNTicket nhưng giữ VPS dùng chung, khi mở rộng mới tách VPS riêng. Trên VPS, Caddy đã được tách thành `~/edge` (Caddy dùng chung, mỗi site một file) nhưng container SaaS vẫn ở mạng `pnticket_edge`. `security_headers` của edge gắn `X-Frame-Options: DENY` cho `app-saas`, chặn khung xem trước của Builder (S113).

**Giải pháp** (kế hoạch ở `proposal.md` "Triển khai bản mới lên VPS dùng chung"):
- Repo: thêm `saas-infra/deploy/edge-site.caddy`, bỏ `shared-proxy.Caddyfile`. `app-saas` có header riêng với `frame-ancestors` chỉ cho Portal. `compose.shared.yml` và `env.example` đổi sang mạng `edge`; `README.md` thêm mục VPS dùng chung (build, chép, hoàn tác, chuyển VPS riêng).
- Máy chủ:
  - Build 3 ảnh `linux/amd64` ở máy local (tag `20261208`), `docker save | gzip | ssh docker load`. Ảnh cũ gắn tag `prev`.
  - Sao lưu compose cũ, `.env` và file site cũ vào `~/saas-miniapp/bak-20261208/` (quyền 700). Chép compose mới, đổi `SHARED_PROXY_NETWORK=edge`, chạy `up -d --no-build`.
  - Edge: chỉ thay `conf/sites/saas-miniapp.caddy`, `caddy validate` rồi `caddy reload`. Không đụng site khác, container PNTicket, WordPress, san-deal. Không commit vào git của `~/edge`.

**Test**:
- `caddy validate` trên máy local (caddy:2-alpine, kèm đoạn `security_headers`) và trên edge: Valid configuration; reload thoát 0. Log edge 5 phút sau: 0 lỗi.
- `migrate` thoát 0, áp `024_two_factor_members.sql` (24 migration); saas-api, saas-portal, saas-runtime healthy. Container SaaS chỉ ở `edge` và `saas-miniapp_default`; `pnticket_edge` còn `pnticket-api`, `pnticket-dashboard`, `edge-caddy`.
- HTTPS: `app-saas` 200, `portal-dashboard/login` 200, `api-saas/health/ready` `{"ok":true}`, `saas.` 200, `dienmaykimbien.com.vn` 200, `san-sale` 200. API PNTicket vẫn trả JSON 404 của chính nó; container PNTicket vẫn Up 44 giờ (không khởi động lại).
- Header `app-saas`: không còn `X-Frame-Options`; có `Content-Security-Policy: frame-ancestors https://portal-dashboard.dienmaykimbien.com.vn`, HSTS, nosniff.
- RAM sau triển khai: còn khả dụng ~1,6GB.

**Kết quả**: bản 08/12 chạy trên VPS; SaaS tách khỏi Caddy và mạng PNTicket, chỉ còn chung máy. Đã bật 2FA bắt buộc với chủ shop (migration 024): tài khoản chủ shop trên bản thật phải bật 2FA ở `/account` mới sửa được dữ liệu. S92 còn mở tới khi chuyển VPS riêng.

## [S114] 2FA tùy chọn, bật/tắt ở trang Cài đặt (BR-070) - 2026-12-08

**Vấn đề**: T5 bắt buộc chủ shop bật 2FA mới sửa được dữ liệu. Chủ dự án muốn 2FA nằm ở trang Cài đặt sau khi đăng nhập, có công tắc bật/tắt, ai không muốn nhập mã mỗi lần đăng nhập thì tắt.

**Giải pháp** (kế hoạch ở `proposal.md` "2FA tùy chọn, bật/tắt ở trang Cài đặt"):
- API: bỏ `requireOwnerTwoFactor`, bỏ kiểm `two_factor` trong `AuthGuard` và câu truy vấn `membership`; bỏ lỗi `403 TWO_FACTOR_SETUP_REQUIRED`. Bật, tắt (mật khẩu + mã), mã dự phòng, thư báo, nhật ký bảo mật giữ nguyên.
- Portal: `/account` đổi tiêu đề "Cài đặt"; chân thanh bên có nút **Cài đặt** cạnh **Đăng xuất**. `TwoFactorSettings` dùng công tắc `role="switch"` (44×24, màu `--primary` khi bật): gạt bật thì hiện QR và ô mã; gạt tắt thì hỏi mật khẩu + mã. Bỏ dải vàng nhắc chủ shop và việc khóa nút sửa khi chưa bật 2FA (`Shell.tsx`). CSS `.switch`, `.switch-row`, `.side__user-actions`.
- Test: `two-factor.int-spec` đổi 3 test (OWNER chưa bật vẫn ghi được; ADMIN ghi được; tắt xong đăng nhập không cần mã và vẫn ghi được). `createTestApp` bỏ tùy chọn `twoFactor`.
- Docs: BR-070, `05-api.md`, `06-ui-web.md` (§2, §3.3), `04-architecture.md`, `07-runbook.md`, `01-product.md`, `08-pilot.md`.

**Test**:
- Node 24: typecheck 5 gói sạch; test 582/582 (schema 24, blocks 24, api 312, runtime 42, portal 180).
- Browser pane `/account`: tiêu đề "Cài đặt", thẻ "Xác thực 2 lớp khi đăng nhập" có công tắc `aria-checked=false` 44×24; khi `aria-checked=true` nền `rgb(29, 78, 216)` (`--primary`); chân thanh bên có "Cài đặt" (đang chọn) và "Đăng xuất"; không còn dải nhắc 2FA. Không bấm công tắc vì tab đang đăng nhập tài khoản của chủ dự án.

**Kết quả**: 2FA tùy chọn cho mọi vai trò. Rủi ro khi chủ shop tắt 2FA ghi ở S114.

**Triển khai VPS (08/12, chủ dự án yêu cầu)**: build lại ảnh API và Portal `linux/amd64` (tag `20261208b`); ảnh sáng 08/12 giữ tag `prev`; `up -d --no-build`: migrate “Không có migration mới”, saas-api và saas-portal healthy. Kiểm: Portal `/login`, API `/health/ready`, Mini App, WordPress đều 200; `auth.guard.js` trong container không còn `TWO_FACTOR_SETUP_REQUIRED`; trang `account` trong ảnh Portal có chữ mới. Container PNTicket và edge không khởi động lại.

## [S48] SMTP nền tảng bằng Brevo (phần làm được trước khi có SMTP key) - 2026-12-08

**Vấn đề**: chưa gửi được thư hệ thống thật (S48). Chủ dự án đã đăng ký Brevo. Mã cũ lấy tên đăng nhập SMTP làm người gửi, mà tên đăng nhập Brevo (`…@smtp-brevo.com`) không phải địa chỉ gửi hợp lệ.

**Giải pháp**:
- API: `SmtpConfig.fromAddress` + hàm `senderOf`; `PLATFORM_SMTP_FROM` trong `config.ts`, `compose.yml`, `env.example`, `.env.example`. `config-check` báo lỗi khi địa chỉ gửi không phải email, hoặc dùng Brevo mà thiếu `PLATFORM_SMTP_FROM`. SMTP của shop không đổi (vẫn gửi bằng tên đăng nhập).
- Script `scripts/test-mail.ts` (`dist/scripts/test-mail.js` trong ảnh) gửi một thư thử, không in mật khẩu.
- `saas-infra/deploy/set-smtp.sh`: đọc SMTP key ẩn, ghi `.env` (giữ quyền 600, bọc nháy đơn để compose không đọc `$`), chạy lại `saas-api`.
- Brevo: thêm tên miền gửi `dienmaykimbien.com.vn`, cách **Manual** (không cấp quyền vào nhà cung cấp DNS), bỏ qua branded subdomain; từ chối cookie không cần thiết. Không tạo SMTP key.
- VPS: ảnh API `20261208c` (bản trước giữ tag `prev`), chép `compose.yml`, `env.example`, `set-smtp.sh`, `README.md`.
- Docs: `07-runbook.md`, `saas-infra/deploy/README.md` mục SMTP nền tảng.

**Test**:
- Node 24: typecheck sạch; test 585/585 (api 315: thêm 2 test `senderOf`, 1 test `config-check`).
- `set-smtp.sh` chạy trên `.env` giả: giữ dòng khác, thay đúng 5 khóa, mật khẩu có `$ & / \ "` giữ nguyên trong nháy đơn, quyền 600, không để lại file tạm.
- VPS: saas-api healthy sau khi đổi ảnh, `api-saas/health/ready` `{"ok":true}`; ảnh có `dist/scripts/test-mail.js`.
- Chưa gửi thư thật: chờ DNS và SMTP key.

**Kết quả**: mọi thứ phía mã và máy chủ đã sẵn; còn 3 việc của chủ dự án (DNS, SMTP key, chạy script), sau đó xác thực tên miền trong Brevo và gửi thư thử. Phát hiện S115 (MX của tên miền trỏ về VPS không có máy chủ thư).

**Gửi thật (08/12, sau khi chủ dự án thêm DNS, tạo SMTP key, chạy `set-smtp.sh`)**:
- DNS: `brevo-code` TXT, CNAME `brevo1._domainkey`, `brevo2._domainkey` có trên cả 4 name server `zonedns.vn`; DMARC cũ (`p=none`) được Brevo chấp nhận, không thêm bản thứ hai; SPF giữ nguyên.
- `.env` VPS: đủ 6 khóa `PLATFORM_SMTP_*`, quyền 600 (không in mật khẩu).
- 18:03: `test-mail` đăng nhập Brevo được, nhưng Brevo từ chối vì tên miền chưa xác thực (resolver của Brevo còn nhớ lần tra DKIM 2 trước khi có bản ghi).
- 18:13: Authenticate domain thành công ("Your domain has been authenticated"); `test-mail` gửi lại, nhật ký Brevo: Sent → **Delivered** tới `dinhhieubds97@gmail.com`. S48 đóng.

## [S116] Nút "Huỷ đăng ký" trên thư hệ thống qua Brevo - 2026-12-08

**Vấn đề**: Gmail hiện "Huỷ đăng ký" trên thư "[Mini App Portal] Xác minh email". Người nhận bấm thì Brevo chặn email đó, thư quên mật khẩu, xác minh, mời sau này bị bỏ mà API không biết.

**Giải pháp**: tra tài liệu Brevo ("FAQs - About list-unsubscribe and list-help headers in emails"): Brevo tự thêm `List-Unsubscribe` cho cả thư giao dịch, mọi gói; thay bằng `List-Help` chỉ cho Enterprise, xét từng trường hợp. Không có cài đặt tự tắt ở gói hiện tại. Giữ nguyên; thêm dòng xử lý sự cố vào `07-runbook.md` (xem và gỡ chặn ở Settings → Transactional emails → Blocked or Unsubscribed contacts). Không đổi mã.

**Test**: không có thay đổi mã. Đọc trang hướng dẫn của Brevo trên Browser pane và tài liệu API (`GET`/`DELETE /smtp/blockedContacts`).

**Kết quả**: S116 còn mở ở mức theo dõi; chủ dự án quyết có cần tự động gỡ chặn bằng API Brevo hoặc xin List-Help khi có nhiều shop.


## [S117] Portal: sidebar nhóm theo việc, Tổng quan gọn - 2026-12-08

**Vấn đề**: sidebar có 19 mục phẳng; trang Tổng quan gom checklist, Xuất bản và form "Giao diện cơ bản" (màu, tên, khẩu hiệu), trùng với trang Giao diện.

**Giải pháp** (chủ dự án chọn A + C, xem `proposal.md` S117):
- `saas-portal/components/layout/Shell.tsx`: `NAV_GROUPS` gồm Bán hàng, Nội dung, Giao diện, Cửa hàng, Tài khoản & gói; nhóm "Quản trị" cho quản trị viên nền tảng. Tên và đường dẫn mục không đổi.
- `saas-portal/app/globals.css`: `.side__group`, `.side__group-title`; trên mobile tiêu đề nhóm ẩn, các mục vẫn cuộn ngang.
- `saas-portal/features/overview/components/Overview.tsx`: bỏ form "Giao diện cơ bản", state `look`, `saveLook`, `useUnsaved`; thêm thẻ "Màu và tên cửa hàng" dẫn sang Giao diện. Màu nằm ở Giao diện (Settings, "Màu thương hiệu"), tên và khẩu hiệu nằm ở khối Đầu trang (`schema-form.ts`: "Tên hiển thị", "Khẩu hiệu").

**Test**:
- `tsc -p tsconfig.json --noEmit` (saas-portal): không lỗi.
- `jest` (saas-portal): 33 suite, 180/180 test qua.
- Browser pane, tài khoản demo local (`localhost:3200`, API `localhost:4100`): desktop hiện đủ 5 nhóm, Tổng quan không còn form; mobile 375px: menu cuộn ngang, không vỡ bố cục.
- Console: chỉ còn lỗi 401 và 502 từ lần tải trang trước khi API chạy; lần tải sau không có lỗi mới.

**Kết quả**: đạt. Chưa kiểm bằng Playwright hay test E2E cho sidebar. Chưa commit (repo không dùng git ở gốc dự án này).

## [S118] Portal: hướng B, thanh trên ngang và rail icon - 2026-12-08

**Vấn đề**: sau S117, sidebar chữ vẫn chiếm 230px bên trái, trong khi chủ dự án chọn hướng B (thanh trên ngang, cột icon thu gọn).

**Giải pháp** (xem `proposal.md` S118):
- `saas-portal/components/layout/Shell.tsx`: `header.topbar` (thương hiệu, chọn cửa hàng, tên và email, Cài đặt, Đăng xuất); `aside.side` là cột icon 64px; mỗi mục có `NavIcon` và `data-tip` (tooltip bên phải), nhãn chữ chỉ cho trình đọc màn hình; số chờ xử lý ở góc icon.
- `saas-portal/components/ui/NavIcon.tsx` (mới): icon theo đường dẫn, cùng nét với `IconButton`.
- `saas-portal/app/globals.css`: lưới `top / rail main`; `.btn` bỏ gạch chân khi là thẻ `<a>`; dưới 720px rail thành hàng ngang cuộn có nhãn chữ, tên nhóm ẩn.
- Tổng quan và Giao diện đã là hai cột, giữ nguyên.

**Test**:
- `tsc -p tsconfig.json --noEmit` (saas-portal): không lỗi.
- `jest` (saas-portal): 33 suite, 180/180.
- Browser pane, tài khoản demo local: desktop hiện thanh trên, rail có icon và badge "1" ở Đơn hàng; trang Giao diện vẫn đủ nút và danh sách khối. Mobile 375px: rail thành hàng ngang cuộn có nhãn; đo bằng JS, `.main` và `.overview` đúng bề rộng 375px/343px.
- Chưa kiểm được tooltip bên phải bằng rê chuột trên trình duyệt; chỉ kiểm bằng CSS.

**Kết quả**: đạt phần kiểm được. Rủi ro còn lại: cột icon không có chữ, người mới phải rê chuột để biết tên mục (đã có tooltip và nhãn trên mobile). Chưa commit.

## [S119] Portal: đối chiếu màu, bán kính và nền với builder.miniapp.vn - 2026-12-08

**Vấn đề**: sau S118 bố cục đã giống, nhưng màu và bề mặt còn phẳng (nền xám nhạt, nút xanh đặc, bo 8–10px), khác builder.miniapp.vn.

**Đối chiếu** (đo computed style trên builder.miniapp.vn, 08/12): nền `#e8eef5` với hai vòng sáng xanh ở góc trên; nút chính gradient 135° `#1677ff → #4096ff`, bo 12px; nút phụ nền `#e6f4ff`, chữ `#1677ff`; khung panel trắng ~95%, `backdrop-filter: blur(12px) saturate(1.5)`, bo 16–19px; chữ `#171717`; font `Be Vietnam Pro` (Inter dự phòng).

**Giải pháp**: chỉnh token trong `saas-portal/app/globals.css`: `--primary: #1677ff`, `--primary-2`, `--primary-soft`, `--bg`, `--text`, `--border`; `body` có nền gradient; `.card`, `.topbar`, `.side` thành panel mờ có blur; `.btn` gradient, bo 12px; `.btn--ghost` nền xanh nhạt; ô nhập bo 10px; `h1` đậm 700. Không đổi cấu trúc JSX.

**Test**: `tsc` saas-portal không lỗi; jest 180/180; Browser pane desktop trang Tổng quan: nền, nút, panel khớp với builder.miniapp.vn trong phạm vi đo được.

**Kết quả**: đạt phần màu và bề mặt. **Chưa làm**: font `Be Vietnam Pro` chưa được tải, portal đang rơi về Inter/hệ thống. Tải font cần một request tới Google Fonts hoặc tự host file font; cần chủ dự án quyết. Chưa commit.

## [S120] Portal: tự host font Be Vietnam Pro - 2026-12-08

**Vấn đề**: S119 đã khớp màu và bề mặt với builder.miniapp.vn, nhưng font còn rơi về Inter/hệ thống.

**Giải pháp**: chủ dự án chọn tự host (08/12). Tải ba file TTF (400, 600, 700) và `OFL.txt` từ kho `google/fonts` (`ofl/bevietnampro`), đặt ở `saas-portal/app/fonts/`. `app/layout.tsx` dùng `next/font/local` với biến `--font-be-vietnam`; `globals.css` dùng biến đó làm font nội dung. Next đóng gói font vào `.next/static`, nên Dockerfile không cần đổi. CSP `font-src 'self'` vẫn đúng vì font phục vụ cùng nguồn. Giấy phép SIL OFL 1.1 đi kèm trong `OFL.txt`.

**Test**: `tsc` saas-portal không lỗi; jest 180/180. Browser pane, trang Tổng quan: `document.fonts` báo `beVietnam` 400, 600, 700 đã tải.

**Kết quả**: đạt. Không tải font từ bên ngoài lúc chạy. Chưa kiểm build Docker; cần chạy `docker build` khi có Docker để xác nhận.

## [S121] Hoàn tác font tự host (S120), kiểm build Docker portal - 2026-12-08

**Vấn đề**: chủ dự án không cho tải font, yêu cầu dùng font hiện tại (S120 bị hủy).

**Giải pháp**: xóa `saas-portal/app/fonts/`; trả `app/layout.tsx` về bản gốc (không còn `next/font/local`); body dùng lại stack hệ thống `system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`. Giữ nguyên màu, bề mặt và bố cục đã làm ở S117–S119.

**Test**: `tsc` saas-portal không lỗi; jest 180/180. Browser pane trang Đơn hàng: bố cục, thanh trên và cột icon hiển thị đúng. `docker build -f saas-infra/docker/portal.Dockerfile .` thoát 0 (ảnh tạm, đã xóa sau khi kiểm).

**Kết quả**: đạt. Mục "chưa build Docker" ở S120 được đóng bằng bằng chứng này. Chưa commit.

## [S122] Tooltip cột icon bị cắt - 2026-12-08

**Vấn đề**: tooltip tên mục bên phải cột icon không hiện. Nguyên nhân: `.side` có `overflow-y: auto`, nên tooltip nằm ngoài 64px bị cắt.

**Giải pháp**: `.side` đổi thành `height: 100vh; overflow: visible` (`saas-portal/app/globals.css`). Tooltip giữ nguyên quy tắc đã có.

**Test**: tsc saas-portal không lỗi; jest 180/180. Browser pane, trang Đơn hàng: rê chuột vào "Lịch hẹn" thì tooltip "Lịch hẹn" hiện bên phải icon.

**Kết quả**: đạt. Còn rủi ro: với màn hình thấp (dưới khoảng 620px), cột icon có thể bị cắt ở các mục cuối; chưa xử lý. Chưa commit.

## [S123] Portal: bố cục theo PNTicket (sidebar kính nổi, topbar kính) - 2026-12-08

**Vấn đề**: chủ dự án chưa đồng ý bố cục S118 (cột icon và thanh trên). Yêu cầu: giống dashboard PNTicket về bố cục; giữ bảng màu sáng; viết lại trong portal, không chép file từ PNTicket (CLAUDE.md: chỉ sao chép có chọn lọc).

**Tham khảo** (chỉ đọc, không sửa): `PhongNhungTicket/Dashboard-admin/next-dashboard/src/components/live/shell.tsx` và `src/app/globals.css` (`.pn-sidebar`, `.pn-glass`, `.pn-shell`, `--sidebar-w`, `--shell-gap`): sidebar kính nổi, nhóm chữ hoa, nút thu gọn, khối tài khoản ở chân; topbar kính nổi.

**Giải pháp** (xem `proposal.md` S123):
- `saas-portal/components/layout/Shell.tsx`: `aside.side` nổi bên trái (232px, thu gọn 68px, nhớ trong `localStorage` khóa `portal-nav-collapsed`); đầu có thương hiệu và nút thu gọn; cuối có tên, email, vai trò, Cài đặt, Đăng xuất. `header.topbar` nổi phía trên nội dung: nhãn nhóm của trang hiện tại và chọn cửa hàng. Mục nhóm vẫn là `NAV_GROUPS`.
- `saas-portal/app/globals.css`: biến `--side-w`, `--side-w-collapsed`, `--shell-gap`; `.side` cố định, `nav` cuộn trong khi chân menu ghim; `.main` lề trái theo sidebar. Dưới 720px: sidebar thành hàng ngang cuộn có nhãn, topbar tĩnh.
- Màu sáng giữ nguyên S119; font hệ thống giữ nguyên S121.

**Test**:
- `tsc -p tsconfig.json --noEmit` (saas-portal): không lỗi.
- `jest` (saas-portal): 180/180.
- Browser pane, trang Đơn hàng: sidebar nổi, nhóm chữ hoa, chân menu có tên và nút; thu gọn còn icon và nội dung dịch đúng; mở lại đúng. Mobile 375px: hàng menu cuộn ngang, `.side nav` rộng 329px có cuộn.
- Chưa kiểm tooltip khi thu gọn trên màn thấp và chưa kiểm các trang khác.

**Kết quả**: đạt phần kiểm được. Màu vẫn sáng, nên chưa giống PNTicket về màu (tối, gradient tím-xanh); nếu cần thì làm riêng ở bước sau. Chưa commit.

## [S124] Kiểm các trang Portal với bố cục S123 - 2026-12-08

**Vấn đề**: sau S123, chưa kiểm các trang còn lại có tràn ngang, đè lên sidebar hay lỗi hiển thị không.

**Cách kiểm**: trên Browser pane, tài khoản demo local (OWNER), mở từng trang và đo bằng JS: độ tràn ngang của tài liệu, mép phải của sidebar, mép trái của tiêu đề nội dung, có hộp lỗi (`.alert--error`) hay không. Kiểm thêm một trang dày dữ liệu bằng ảnh (Sản phẩm).

**Kết quả**:
- 19 trang trong khu vực quản trị (Tổng quan, Đơn hàng, Lịch hẹn, Thanh toán, Thông báo, Giao diện, Sản phẩm, Danh mục, Banner, Dịch vụ, Ưu đãi, Tin tức, Chi nhánh, Thông tin cửa hàng, Tài nguyên, Kho tiện ích, Ví Credit, Thành viên, Cài đặt): không tràn ngang (chênh lệch -15px, tức không tràn), nội dung bắt đầu ở 256px, sau mép sidebar 244px, không có hộp lỗi; tiêu đề trang đúng.
- Kho mẫu (`/mau`) là trang công khai, không dùng khung quản trị nên không có sidebar; bình thường.
- Trang Sản phẩm (ảnh): lưới danh sách và nút gọn gàng, không đè.
- Lưu ý: chân sidebar (Cài đặt, Đăng xuất) bị che một phần ở cửa sổ thấp (khoảng 516px) do huy hiệu công cụ phát triển ở góc. Đây không phải lỗi của bố cục.

**Chưa kiểm**: trang Platform (quản trị nền tảng, cần tài khoản quản trị nền tảng); các trạng thái rỗng và lỗi của từng trang (cần dữ liệu khác); hiển thị trên màn hình thấp.

**Kết quả chung**: đạt. Chưa commit.

## [S125] Portal: kiểm trạng thái rỗng, tải và lỗi; thêm nút Thử lại khi lỗi tải tài khoản - 2026-12-08

**Vấn đề**: chủ dự án yêu cầu kiểm các trạng thái (rỗng, đang tải, lỗi). Khi API tắt, màn lỗi của `Shell` (`if (!me)`) chỉ hiện hộp lỗi giữa trang: không có menu và không có cách thử lại tại chỗ.

**Cách kiểm**: trên Browser pane, tài khoản demo local (OWNER) của shop "Sunday Boutique". Rỗng: mở các trang Đơn hàng, Lịch hẹn, Dịch vụ, Tin tức, Chi nhánh, Thanh toán, Ví Credit. Lỗi: dừng service `api`, tải lại portal, quan sát màn lỗi, rồi khởi động lại `api` và bấm Thử lại.

**Giải pháp**:
- `saas-portal/components/layout/Shell.tsx`: trong nhánh `if (!me)`, khi có lỗi thì hiện `ErrorBox` kèm nút "Thử lại" (`window.location.reload()`), kiểu `btn btn--ghost`.
- `saas-portal/app/globals.css`: thêm `.center-stack { align-items: center; }` để nút và hộp lỗi căn giữa.

**Test**:
- Rỗng: Đơn hàng "Chưa có đơn hàng. Đơn khách đặt trong Mini App sẽ hiện ở đây."; Lịch hẹn có thông báo tắt đặt lịch và "Chưa có lịch hẹn đang chờ…"; Dịch vụ "Chưa có dịch vụ."; Tin tức "Chưa có bài viết."; Chi nhánh "Chưa có chi nhánh…"; Thanh toán "Chưa có giao dịch nào"; Ví 0 Credit. Các trạng thái rỗng đều có câu giải thích và gợi ý bắt đầu.
- Lỗi (API tắt): trước sửa, màn lỗi chỉ có hộp lỗi, không có nút. Sau sửa: có nút "Thử lại". Sau khi khởi động lại `api` và bấm Thử lại, trang Đơn hàng tải lại đúng với menu đầy đủ.
- Tải: màn "Đang tải…" là chuỗi chữ tĩnh trong lúc chờ `me`; chưa chụp được vì tải quá nhanh.
- `tsc -p tsconfig.json --noEmit` (saas-portal) và `jest` đã chạy sau sửa ở S125 (xem kết quả bên dưới).

**Kết quả**: đạt phần kiểm được. Rỗng và lỗi tải tài khoản đã đúng; riêng lỗi từng trang (hộp `.alert--error` khi API lỗi giữa chừng) và trang Platform chưa kiểm. Chưa commit.

## [S126] Portal: chép UI/UX bố cục Dashboard-admin PNTicket - 2026-12-08

**Vấn đề**: chủ dự án: "Chỉ copy UI UX sang cho đúng layout thôi". Bố cục S123 mới gần giống PNTicket (sidebar 232px, nút thu gọn trong đầu sidebar, chân sidebar hai nút, topbar không có ngày giờ và menu tài khoản, điện thoại dùng hàng menu cuộn ngang). Cùng lúc chủ dự án xác nhận cấu trúc gốc `saas-portal/`, `saas-apps/`, `saas-api/`, `saas-infra/`, `saas-docs/`: đã xong ở S105 (thêm `saas-shared/`), kiểm lại hôm nay vẫn đúng.

**Tham khảo** (chỉ đọc): `PhongNhungTicket/Dashboard-admin/next-dashboard/src/components/live/shell.tsx`, `src/app/globals.css` (`.pn-shell`, `.pn-sidebar`, `.pn-sidebar-collapse`, `.pn-nav-*`, `.pn-topbar`, `.pn-bottom-nav`, `.pn-account-menu`). Viết lại bằng CSS thuần của Portal; không chép logic PNTicket (chuông ảnh chuyển khoản, tìm nhanh ⌘K, kiểm phiên, đổi theme, ẩn thanh khi cuộn).

**Giải pháp** (kế hoạch: `proposal.md` S126):
- `saas-portal/components/layout/Shell.tsx`: logic giữ nguyên (cửa hàng, số chờ, `guardLinks`, đăng xuất, các dải thông báo). Bố cục mới:
  - Thanh bên kính nổi 260px (thu gọn 84px), cách mép 16px, bo 22px. Nút thu gọn tròn 30px trên mép phải, mũi tên xoay; phím `[`.
  - Đầu thanh bên: dấu chữ cái + tên cửa hàng + "Mini App Portal". Nhóm chữ hoa; mục cao 44px, icon tô màu chính khi đang chọn; thu gọn thì số chờ thành chấm.
  - Chân thanh bên: avatar, tên, vai trò (Chủ cửa hàng / Quản lý / Nhân viên); nút Đăng xuất nền đỏ nhạt.
  - Nhãn nổi khi thu gọn render qua portal ra `body`, nên menu vẫn cuộn được ở màn hình thấp (phần còn lại của S122).
  - Topbar kính dính: "Nhóm › Trang" và ngày giờ Việt Nam; bên phải chọn cửa hàng và menu tài khoản (email, vai trò, Cài đặt, Đăng xuất).
  - Dưới 1024px: ẩn thanh bên; nút mở ngăn trượt; thanh điều hướng dưới (Tổng quan, Đơn hàng, Lịch hẹn, Giao diện, Thêm), có chấm đỏ khi có việc chờ.
  - "Cài đặt" thành mục menu trong nhóm "Tài khoản & gói". Menu quản trị nền tảng đổi nhãn "Quản trị: Nạp tiền/Hóa đơn" thành "Nạp tiền/Hóa đơn" (đã nằm trong nhóm "Quản trị").
  - Nội dung rộng tối đa 1536px, có chân trang "tên cửa hàng · Giờ Việt Nam (UTC+7)" và liên kết "Đến nội dung chính".
- `saas-portal/app/globals.css`: thay khối khung trang S123 bằng khối S126 (biến `--side-w`, `--glass`, `--line`…). Nút của khung dùng lớp `.shell-btn` vì `.icon-btn` đã có ở các trang khác.
- `saas-portal/components/ui/NavIcon.tsx`: thêm icon `/account`.
- Màu giữ bảng sáng S119, font hệ thống S121.

**Test**:
- `pnpm typecheck` toàn workspace sạch; `pnpm test`: schema 24, blocks 24, api 315, apps 42, portal 180 (đều qua) trước khi sửa; sau khi sửa: `tsc` portal sạch, jest portal 180/180.
- Browser pane 1290px, tài khoản demo local (OWNER + quản trị nền tảng): 21 trang (19 trang quản trị + 2 trang Platform) không tràn ngang, nội dung bắt đầu ở 292px (sau mép thanh bên 276px), topbar ghi đúng "Nhóm › Trang". Thu gọn còn 84px; rê chuột "Lịch hẹn" thì nhãn nổi hiện bên phải, menu vẫn cuộn. Phím `[` (gửi sự kiện bàn phím) mở/thu đúng, lưu `portal-nav-collapsed`. Menu tài khoản mở, đóng bằng Esc.
- 375px: thanh bên ẩn, thanh dưới 5 mục, ngăn trượt mở và chọn "Lịch hẹn" thì chuyển trang và tự đóng; Tổng quan, Giao diện, Sản phẩm, Hóa đơn không tràn ngang.
- Hộp đỏ ở trang Hóa đơn là cảnh báo của trang (1 hóa đơn quá 1 ngày), không phải lỗi tải.

**Kết quả**: đạt. Chưa có: tìm nhanh ⌘K, đổi giao diện tối, ẩn thanh khi cuộn (logic riêng của PNTicket, cần chủ dự án quyết nếu muốn). Chưa commit.

## [S127] Portal: giữ khung trang và cho thử lại khi API lỗi giữa chừng - 2026-12-08

**Vấn đề** (phần "chưa kiểm" của S125): đang dùng Portal thì API lỗi, bấm sang trang khác thì mất cả thanh bên lẫn topbar, chỉ còn "Máy chủ đang gặp sự cố". Nguyên nhân: mỗi `app/*/page.tsx` tự bọc `<Shell>`, nên mỗi lần chuyển trang Shell được dựng lại và tải lại `auth/me` từ đầu. Cùng nguyên nhân làm mỗi lần chuyển trang lại nháy "Đang tải…" toàn màn hình và thanh bên thu gọn chạy lại hiệu ứng. Thêm nữa, 9 trang khi tải dữ liệu lỗi chỉ hiện một dòng đỏ, không có tiêu đề hay nút thử lại.

**Giải pháp**:
- `saas-portal/components/layout/Shell.tsx`: biến `kept` cấp module giữ `me`, cửa hàng đang chọn, trạng thái thu gọn và gói theo cửa hàng trong tab trình duyệt (chỉ gán trong effect/handler, nên không lộ giữa các request ở server). Shell dựng lại thì hiện ngay bằng dữ liệu đã giữ và vẫn tải lại ở nền; tải `auth/me` lỗi mà đã có dữ liệu thì giữ khung, để trang tự báo lỗi. 401 vẫn chuyển về `/login` (trong `lib/client.ts`). Đăng xuất thì xóa `kept`.
- `saas-portal/components/ui/ui.tsx`: thêm `LoadError` (hộp lỗi + nút "Thử lại", mặc định tải lại trang). Dùng ở chỗ tải dữ liệu cả trang của Payments, Alerts, Addons, Wallet, Overview, TwoFactorSettings, Builder, Usage. ShopProfile thêm nút "Thử lại" dưới hộp lỗi sẵn có.
- Cách đúng hơn là một `layout.tsx` chung (route group) bọc Shell một lần, nhưng phải chuyển thư mục trang nên cần chủ dự án duyệt (ADR-002); chưa làm.

**Test**:
- `tsc` portal sạch, jest portal 180/180.
- Browser pane (demo local): API chạy, bấm menu Đơn hàng → Lịch hẹn → Sản phẩm → Tổng quan: không lần nào mất thanh bên (đo mỗi 100ms trong 2 giây).
- Dừng API rồi bấm menu qua 14 trang (Đơn hàng, Lịch hẹn, Thanh toán, Sản phẩm, Giao diện, Thông tin cửa hàng, Ví, Tài nguyên, Kho tiện ích, Thông báo, Tổng quan…): khung trang còn ở mọi trang, mỗi trang có hộp lỗi; 7 trang kiểm nút đều có "Thử lại". Bật lại API, bấm "Thử lại" ở Tổng quan: trang tải đúng, không còn lỗi.
- Ghi chú: sửa `ui.tsx` làm dev server tải lại cả trang, `kept` mất, nên lần đó thấy lại màn lỗi toàn trang (đúng như thiết kế với lần tải đầu).

**Kết quả**: đạt. Chưa commit. Đã trả thanh bên về trạng thái mở rộng sau khi kiểm.

## [S128] Portal: một `layout.tsx` chung bọc Shell (route group `app/(admin)`) - 2026-12-08

**Vấn đề**: S127 tìm ra mỗi `page.tsx` tự bọc `<Shell>`, nên chuyển trang thì khung bị dựng lại: tải lại tài khoản, nháy "Đang tải…", mất menu khi API lỗi. S127 vá tạm bằng bộ nhớ trong tab. Chủ dự án duyệt cách sửa tận gốc (đổi thư mục, ADR-002): "Duyệt, làm đi".

**Giải pháp** (kế hoạch: `proposal.md` S128):
- Chuyển 15 trang quản trị vào `saas-portal/app/(admin)/` (`page.tsx` của `/`, `account`, `addons`, `alerts`, `bookings`, `builder`, `content/[kind]`, `members`, `orders`, `payments`, `platform/{invoices,topups}`, `profile`, `usage`, `wallet`). Route group không vào URL.
- `app/(admin)/layout.tsx` bọc `<Shell>` một lần; bỏ `<Shell>` và sửa import tương đối trong từng page (script, có bản sao `app` và `components` trước khi chuyển trong scratchpad).
- `Shell.tsx`: gỡ bộ nhớ `kept` của S127 (không cần nữa); dải "flash" sau khi tạo shop tự ẩn khi chuyển sang trang khác (trước đây ẩn nhờ Shell bị dựng lại). Giữ `LoadError` của S127.
- `lib/structure.spec.ts`: test mới, chỉ `app/(admin)/layout.tsx` được import Shell.
- Tài liệu: `PROJECT_STRUCTURE.md`, `.kiro/agents.md`, `saas-docs/06-ui-web.md` (mục 1, mục 2 viết lại theo khung S126/S128, mục 2.1, checklist), ADR-002 trong `saas-docs/decisions.md`.
- Trang công khai và đăng nhập giữ chỗ cũ: `login`, `forgot-password`, `reset-password`, `verify-email`, `invite`, `mau`, `dieu-khoan`, `chinh-sach-du-lieu`, `api`.

**Test**:
- `pnpm typecheck` toàn workspace sạch; `pnpm test` toàn workspace qua (portal 181/181, thêm 1 test cấu trúc).
- `docker build -f saas-infra/docker/portal.Dockerfile .` thoát 0; bảng route của `next build` giữ nguyên mọi URL (không có `(admin)`). Chạy thử ảnh (biến https giả, API local): `/login`, `/orders`, `/content/product` 200; `/khong-ton-tai` 404. Ảnh thử đã xóa.
- Dev server khởi động lại: 28 route (21 trang quản trị, 7 trang công khai) trả 200.
- Browser pane: bấm menu qua Đơn hàng, Sản phẩm, Giao diện, Cài đặt, Tổng quan: thanh bên là **cùng một phần tử DOM** suốt (không dựng lại), tiêu đề và mục đang chọn đúng. Không dừng API để kiểm lại vì chủ dự án đang dùng Browser pane; khung không còn tải lại `auth/me` khi chuyển trang nên không thể mất vì lỗi API.

**Kết quả**: đạt. Phát hiện S129 (kind nội dung không tồn tại trả 200). Chưa commit.

## [S130] Portal: menu chọn cửa hàng tự dựng thay `<select>` gốc - 2026-12-08

**Vấn đề**: Bấm ô chọn cửa hàng trên topbar bật popup lỗi. Popup của `<select>` gốc do trình duyệt vẽ, lệch hoặc vẽ lỗi trong trình duyệt nhúng, khác hẳn Portal. Popup này cũng không hiện được dòng phụ, nên 2 shop cùng tên "Sunday Boutique" trông y hệt nhau.

**Giải pháp**:
- `Shell.tsx`: nút `.shop-pick__btn` (`aria-haspopup="listbox"`) mở `ul[role=listbox]`. Mỗi dòng có avatar chữ cái, tên, vai trò, kèm 4 ký tự cuối mã khi tên trùng; dòng đang chọn có ✓.
- Bàn phím: ↓ mở menu; ↑/↓ di chuyển; Enter/Space chọn; Esc đóng và trả focus về nút. Bấm ra ngoài hoặc chuyển trang thì đóng.
- Vẫn gọi `confirmLeave()` trước khi đổi shop. Có một shop thì hiện tên tĩnh.
- `globals.css`: khối `.shop-pick*` theo kiểu menu tài khoản, tắt chuyển động khi `prefers-reduced-motion`.
- Luật mới ở `saas-docs/06-ui-web.md` mục 2.2, và một dòng trong checklist mục 15.

**Test**:
- `tsc --noEmit`: đạt. `jest` portal: 181/181.
- Browser pane, desktop:
  - Menu mở đủ 5 shop, 2 "Sunday Boutique" phân biệt bằng "mã 1bfa" / "mã b396".
  - ↓ rồi Enter đổi sang shop b396, menu đóng, focus về nút, `localStorage` đổi đúng.
  - Esc đóng menu, focus về nút.
  - Đã chọn lại shop 1bfa như ban đầu.
- 375px: menu nằm trong màn (trái 18, phải 298).
- Console không có lỗi mới.

**Kết quả**: đạt. Chưa commit.

## [S131] Quy tắc layout / UX / component Portal - 2026-12-09

**Vấn đề**: `.kiro/design_rules.md` mới có luật chung và Builder; thiếu luật cho khung, trải nghiệm và component Portal, nên các lỗi S126–S130 (class trùng, popup `<select>`, trạng thái lỗi mất khung) chưa có luật chặn.

**Giải pháp**: thêm mục Layout (khung `(admin)`, token, breakpoint 1024px, thang z-index, lớp nổi không tràn 375px), UX (4 trạng thái, một hành động chính, xác nhận phá hủy, form, tiếng Việt, giờ VN, chạm 44px), Component Portal (dùng lại trước khi tạo, `ui/` không gọi API, đủ trạng thái, không `<select>` gốc, icon, chuyển động, BEM). Số z-index lấy đúng từ `globals.css`.

**Test**: tài liệu: đối chiếu các số với `globals.css` (sửa thang z-index và bỏ `.panel` không có thật). Không chạy mã.

**Kết quả**: đạt. Chưa commit.

## [S132] Chân thanh bên: hàng tài khoản mở menu (kiểu ChatGPT) - 2026-12-09

**Vấn đề**: Cuối thanh bên là khối avatar + tên + nút Đăng xuất đỏ to, chiếm chỗ và khác kiểu hàng tài khoản của ChatGPT mà chủ dự án muốn theo.

**Giải pháp**:
- `Shell.tsx`: hàng `.side-account__btn` (avatar, tên, vai trò, mũi tên lên; `aria-haspopup`, `aria-expanded`). Bấm mở `.account__menu.side-account__menu`: avatar, tên, email · vai trò; Cài đặt; Đăng xuất. Dùng lại class `account__*` của menu topbar.
- Đóng bằng Esc (trả focus về hàng), bấm ngoài (`closest('.side-account')`), đổi trang.
- `globals.css`: bỏ `.btn.side__logout`, `.side__who`; thêm `.side-account*`. Thu gọn: menu mở sang phải rail.
- Nhãn nổi (tooltip) của hàng chỉ hiện khi menu đóng.

**Test**:
- tsc đạt; jest portal 181/181.
- Browser: bản rộng, menu nằm trên hàng (đáy 723 < đỉnh hàng 737); thu gọn: menu mở bên phải rail (trái 115 > phải rail 100); ngăn trượt 375px: menu trong màn (25–287 / 375). Esc và bấm ngoài đều đóng.
- Sửa một lỗi trên đường: rule vị trí bị `.account__menu` ghi đè do thứ tự CSS (menu mở xuống dưới ngoài màn); đã tăng độ ưu tiên.

**Kết quả**: đạt. Chưa commit.

## [S133] Trang "Đang phát triển" theo mẫu builder.miniapp.vn - 2026-12-09

**Vấn đề**: Mẫu builder.miniapp.vn có nhiều trang và tiện ích (khách hàng, thẻ thành viên, tiếp thị liên kết, phản ánh, bảo hành, khảo sát, lấy số, MiniChat, MiniGame, tên miền riêng) mà Portal chưa có. Chủ dự án cần các trang này có mặt để phát hành web app; chưa làm thì báo thân thiện, không ẩn.

**Giải pháp**:
- `features/coming-soon/lib/catalog.ts`: danh mục 10 trang (slug, tên, mô tả, 3 việc dự kiến) và `findComingSoon`; `catalog.spec.ts` (3 test): slug duy nhất, không trùng route có sẵn, đủ nội dung.
- `features/coming-soon/components/ComingSoon.tsx`: banner gradient + icon lớn + nhãn **Đang phát triển** + mô tả + nút Về Tổng quan / Xem Kho tiện ích; khối "Dự kiến làm được".
- `app/(admin)/[feature]/page.tsx`: route động; slug không có trong danh mục thì `notFound()`.
- `Shell.tsx`: nhóm menu **Sắp ra mắt** sinh từ danh mục; `NavIcon` có icon 10 trang và prop `size`.
- Đã thử gắn nhãn "Sắp có" ở từng mục menu nhưng 10 nhãn làm tên bị cắt ("Thẻ thành vi…"), nên bỏ; dùng tên nhóm.

**Test**:
- tsc đạt; jest portal 184/184 (thêm 3).
- Browser: 10 route trả 200 và có chữ "Đang phát triển"; menu đang chọn và breadcrumb đúng ("Sắp ra mắt › Thẻ thành viên"); 375px không tràn ngang.
- `/khong-co` hiện nội dung không tìm thấy nhưng HTTP 200 (cùng gốc S129), ghi S134.

**Kết quả**: đạt. Chưa commit.

## [S135] Menu tài khoản gọn hơn theo ChatGPT - 2026-12-09

**Vấn đề**: Popup tài khoản chỉ có Cài đặt và Đăng xuất, trong khi menu ChatGPT mẫu gom các lối tắt thường dùng và Trợ giúp.

**Giải pháp**: `AccountMenuBody` trong `Shell.tsx`, dùng cho cả menu chân thanh bên và menu avatar topbar (hết lặp). Mục: Ví Credit, Thông tin cửa hàng (ẩn với STAFF), Tài nguyên, Cài đặt, Trợ giúp (bấm bung/thu, `aria-expanded`, chứa Điều khoản dịch vụ và Chính sách dữ liệu), Đăng xuất. Menu có `max-height` và cuộn khi màn thấp. Không thêm mục chưa có trang thật (Trung tâm trợ giúp, Báo lỗi, Phím tắt).

**Test**: tsc đạt; jest 184/184. Browser: menu chân thanh bên có đủ 8 dòng khi mở Trợ giúp, nằm trong màn; menu topbar có 6 mục, bấm Tài nguyên thì sang `/usage` và menu đóng.

**Kết quả**: đạt. Chưa commit.

## [0.3] Khởi tạo git + GitHub Actions CI - 2026-12-09

**Vấn đề**: Mã nguồn chỉ nằm local, chưa `git init`; chưa có CI. Chủ dự án đã tạo repo GitHub (`dinhxuanhieu97/Project-mini-app`, public) và cho quy ước nhánh mới `hieu_feature-<tên-tính-năng>` (không chứa chữ "claude", khác mẫu `hieufeature_<tên>` cũ trong `CLAUDE.md` — cần chủ dự án xác nhận lại để sửa `CLAUDE.md`).

**Giải pháp**: Kế hoạch đầy đủ ở `proposal.md` [0.3]. `git init -b main`, gắn `origin`. Rà soát trước khi add: loại `mẫu-docs/` khỏi commit (đây là clone riêng của repo khác, `bangdinh/cardflow-docs`, không thuộc dự án này — đã thêm vào `.gitignore`); quét không thấy file `.env`, `.pem`, `.key`, `id_rsa*` hay secret nào lọt. Commit đầu (`9ad7d21`, 492 file) đẩy thẳng lên `main` vì repo đang trống. Thêm `.github/workflows/ci.yml` trên nhánh `hieu_feature-ci-cd-pipeline` (commit `500144b`): job `test` (service Postgres 16, `pnpm db:setup` rồi `pnpm typecheck` + `pnpm test` cho cả 5 package) và job `docker-build` (build thử 3 ảnh `api`/`portal`/`runtime`, chỉ kiểm dựng được, không push registry, không deploy). Mở PR #1 vào `main`, không tự merge; đã bật Auto-fix (CI/conflict/review comment tự báo session).

**Test**: PR #1 ([pull/1](https://github.com/dinhxuanhieu97/Project-mini-app/pull/1)) — CI chạy lần đầu trên GitHub Actions: job `test` xanh (migrate + typecheck + test cả 5 package), job `docker-build` xanh (3 ảnh dựng không lỗi). 2/2 check pass, `mergeStateStatus: CLEAN`.

**Kết quả**: đạt. Đã commit và push (`main` 9ad7d21 + `hieu_feature-ci-cd-pipeline` 500144b), PR #1 mở, CI xanh, mergeable. Đã bật Auto-fix (CI đỏ lại/conflict/review comment sẽ tự báo). Chủ dự án tự bấm merge khi ưng ý.

## [0.3b] Workflow deploy thủ công lên VPS dùng chung - 2026-12-09

**Vấn đề**: Triển khai lên VPS `157.10.200.117` (dùng chung với PNTicket và site khác) hoàn toàn bằng tay: build ảnh ở máy local, `docker save | ssh | docker load`, đổi tag.

**Giải pháp**: `.github/workflows/deploy.yml` (PR #2): chỉ chạy bằng `workflow_dispatch`; job `build` dựng 3 ảnh linux/amd64 tag theo short SHA; job `deploy` gắn Environment `production` (Required reviewer) chép ảnh qua SSH, gắn `prev`/`latest`, `docker compose -f compose.yml -f compose.shared.yml up -d --no-build`, health check `/health/ready`, tự rollback về `prev` nếu fail. Không đụng `~/edge`. Cấu hình do chủ dự án tự làm: user SSH `deploy` + khóa riêng cho CI (đã gỡ khóa cá nhân khỏi `authorized_keys` của user này), secrets `DEPLOY_SSH_HOST/USER/KEY/KNOWN_HOSTS` (fingerprint ED25519 của host đã đối chiếu với `ssh-keygen -lf` trên VPS), variable `API_DOMAIN`.

**Test**: Run thật đầu tiên (run 48294881828, commit `c86b18e`), chủ dự án Approve ở cổng `production`: build và deploy xanh. Trên VPS: `saas-{api,portal,runtime}:c86b18e` = `latest`, `prev` giữ ảnh cũ; container `saas-miniapp-*` healthy. HTTP 200 tại `/health/ready` của API, `/login` của Portal và runtime. Lỗi gặp khi cấu hình: `API_DOMAIN` ban đầu tạo nhầm thành secret (workflow đọc `vars.`), đã chuyển sang variable trước khi chạy.

**Kết quả**: đạt. **Chưa kiểm:** auto-rollback khi health check fail (chưa giả lập lỗi); `can_admins_bypass` của Environment đang bật.

## [S136] Popup phụ "Trợ giúp" bung bên cạnh menu tài khoản - 2026-12-09

**Vấn đề**: Chủ dự án so với ảnh ChatGPT: mục Trợ giúp phải mở popup riêng bên cạnh menu chính, không bung xuống trong menu (S135).

**Giải pháp**: `AccountMenuBody` nhận `flyout`. Rê chuột hoặc bấm "Trợ giúp" thì hiện `.account__flypanel` (cùng kiểu khung với menu chính) sát đáy dòng Trợ giúp: sang phải ở menu thanh bên (sát mép trái), sang trái ở menu avatar topbar (sát mép phải). Khe 14px nằm trong vùng rê nên chuột đi sang popup không làm nó đóng. Dưới 640px hoặc màn thấp dưới 560px: bung xuống trong menu (CSS). Chuột: bấm chỉ giữ mở (rê vào đã mở, bấm không được đóng lại); cảm ứng và màn hẹp: bấm bật/tắt.

**Test**: tsc đạt; jest 184/184. Browser: thanh bên: popup phụ trái 270 > phải menu 263, đáy khớp dòng Trợ giúp; topbar: popup bên trái menu; bấm khi đã mở thì vẫn mở; 375px: dạng bung xuống nằm trong màn (97–343 / 375). Đã sửa lỗi phát hiện khi thử: bấm sau khi rê làm popup đóng.

**Kết quả**: đạt. Chưa commit.

## [S138] API lịch sử cho chuông Portal - 2026-12-11

**Vấn đề.** S137 cần API đọc lịch sử riêng cho chuông. Nguồn tham chiếu là `payment-proof-notices` và `StaffAlertsService.proofHistory` của Phong Nhung Ticket.

**Giải pháp.** Thêm `GET /v1/manage/alerts/history` ở feature `alerts`, dùng `AuthGuard`, quyền của shop và `DbService.withMerchant`. Giữ cách giới hạn lịch sử của PNTicket, áp dụng cho đơn hàng và lịch hẹn online của SaaS. API trả trạng thái hiện tại trong tối đa 50 mục của 7 ngày gần nhất. ID giữ nguyên khi đổi trạng thái. Truy vấn dùng các bảng SaaS hiện có.

**Test.** Ba ca integration trên PostgreSQL 16 tạm. Trước khi thêm route, cả ba trả 404. Lần chạy đầu sau khi thêm route phát hiện đơn mẫu thiếu dòng sản phẩm khi gọi API đổi trạng thái. Đã bổ sung dòng sản phẩm vào dữ liệu test. Cả ba ca đạt, gồm xác thực, STAFF, truy cập chéo shop, thứ tự, giới hạn và ID ổn định. Trên Node 24.14.0 và pnpm 10.28.0, `corepack pnpm -r typecheck` đạt cả 5 gói và `corepack pnpm -r test` đạt 599/599 (API 318, Portal 191, runtime 42, schema 24, blocks 24). Bộ pnpm 12 trên PATH đã làm gián đoạn lần kiểm đầu. Đã khôi phục thư viện theo lockfile và chạy lại bằng bản ghim (S139).

**Kết quả.** Hoàn tất API đọc. Phong Nhung Ticket lưu trạng thái đã đọc ở trình duyệt, do đó luồng chuyển sang SaaS chỉ cung cấp lịch sử; lưu trạng thái đọc theo tài khoản và gắn giao diện thuộc phạm vi sau.

## [S137] Gắn chuông lịch sử vào topbar Portal - 2026-12-11

**Vấn đề.** Chuông S137 chưa được gắn vào Shell. Lịch sử đơn và lịch cần lấy từ API S138 của cửa hàng đang chọn.

**Giải pháp.** Đặt chuông ngay trước avatar. Popup hiển thị lịch sử qua BFF, nhắc gói và hóa đơn từ Shell. Lịch sử tự làm mới mỗi 20 giây khi tab đang hiện và khi chuyển trang. **Đọc tất cả** lưu theo tài khoản và cửa hàng trong localStorage, đồng bộ giữa các tab. Mục đã đọc giữ nguyên khi đơn hoặc lịch đổi trạng thái.

**Test.** Spec bổ sung ban đầu chưa chạy vì thiếu hợp đồng lịch sử và hàm khóa lưu trữ. Sau khi triển khai, typecheck đạt 5 gói và test đạt 600/600 (API 318, Portal 192, runtime 42, schema 24, blocks 24). Chrome trên demo Luna Spa kiểm API thật, rỗng, Đọc tất cả qua reload, đổi shop, Esc trả focus, bấm ngoài, Xem tất cả, lỗi API và Thử lại. Popup ở 375 px có mép trái 13 px và rộng 349 px. Ở 768 và 1280 px rộng 420 px và nằm trong màn hình.

**Kết quả.** Demo Portal chạy ở `http://127.0.0.1:3200` với cơ sở dữ liệu preview riêng. Trạng thái đọc lưu trên trình duyệt, phạm vi lịch sử theo hợp đồng S138.

## [S140] Trạng thái đọc và số trên chuông - 2026-12-11

**Vấn đề.** Bấm một dòng chỉ mở trang nghiệp vụ. Badge chưa giảm vì S137 chỉ lưu đã đọc khi bấm Đọc tất cả.

**Giải pháp.** Đánh dấu từng tin khi mở. Thêm bộ lọc Tất cả/Chưa đọc và nhóm Chưa đọc/Đã đọc, theo luồng của Dashboard Phong Nhung Ticket. Tính badge và danh sách từ cùng tập ID địa phương, ưu tiên giữ ID đang hiển thị khi đầy bộ nhớ. Nạp lịch sử ngay khi mở popup, ngoài cập nhật định kỳ trong tab đang hiện.

**Test.** Spec mới ban đầu báo thiếu hàm lưu và nhóm trạng thái. Sau sửa, typecheck 5 gói và 601/601 test đạt. Chrome 375 px kiểm bằng lịch hẹn và đơn thật của demo: 2 → 1 sau khi mở lịch hẹn, 1 → 2 sau khi tạo đơn bằng API thật trong lúc popup đang mở, rồi 2 → 0 khi Đọc tất cả. Hai tab cùng cập nhật và tải lại vẫn giữ trạng thái. Popup rộng 349 px, mép trái 13 px.

**Kết quả.** Hoàn tất luồng đọc và badge theo tài khoản, cửa hàng trong trình duyệt. Trạng thái đã đọc và trạng thái nghiệp vụ của đơn/lịch được hiển thị riêng.

## [S141] Chiều rộng nút chọn cửa hàng - 2026-12-11

**Vấn đề.** Nút chọn cửa hàng trên topbar dùng chiều rộng cố định 240 px ở 1080 px.

**Giải pháp.** Nút và phần bọc dùng `width: max-content`, giới hạn chiều rộng theo màn hình. Trên điện thoại, neo hai mép menu chọn vào topbar để danh sách nằm trong màn hình khi nút thu hẹp.

**Test.** Chrome trên trang Lịch hẹn ở 1080 px đo nút Luna Spa 114 px, bằng chiều rộng tên, mũi tên và đệm. Ở 375 px, tên dài được rút gọn, chuông và avatar vẫn hiển thị, menu rộng 349 px và trang không cuộn ngang. Typecheck đạt cả 5 gói, 601/601 test đạt.

**Kết quả.** Demo local hiển thị nút theo nội dung.

## [S142] Form cài đặt lịch hẹn - 2026-12-11

**Vấn đề.** Form cài đặt hiển thị các trường liên tiếp theo một cột và khó quét.

**Giải pháp.** Nhóm giờ nhận lịch, quy tắc và nhân viên. Giữ checkbox ngày trong tuần với trạng thái chọn rõ. Dùng hai select Giờ/Phút theo hệ 24 giờ và gửi API theo định dạng `HH:mm`. Các ô số có đơn vị và form co theo màn hình.

**Test.** Chrome 1115 và 375 px kiểm bố cục, nút Luna Spa 114 px ở desktop và không cuộn ngang ở 375 px. Kiểm 7 ngày, 24 giờ, 60 phút, đổi ngày bằng phím Space, lưu giờ 08:35 qua API và tải lại. Đã khôi phục cài đặt demo. Typecheck 5 gói và 601/601 test đạt.

**Kết quả.** Demo mở tại `/bookings?muc=cai-dat`.

## [S143] Căn hàng ô nhập Quy tắc đặt lịch - 2026-12-11

**Vấn đề.** Ở 350 px, nhãn Khoảng cách khung giờ xuống hai dòng và đẩy ô chọn xuống thấp hơn ô kế bên.

**Giải pháp.** Giữ nhãn ở đầu hàng và căn đáy điều khiển. Ô số có đơn vị cao 44 px tính cả viền, bằng ô chọn. Bổ sung quy tắc vào `.kiro/design_rules.md` và ví dụ, checklist cùng bảng tổng hợp các sửa lỗi UI liên quan trong `saas-docs/06-ui-web.md`.

**Test.** Chrome 350 px đo nhãn đầu cao 39 px, nhãn kế bên cao 19,5 px. Hai ô vẫn có cùng cạnh trên và cạnh dưới. Đã kiểm tương tự ở 375 và 1115 px. Typecheck 5 gói, 601/601 test và `git diff --check` đạt. Đã rà liên kết và nội dung bảng tổng hợp.

**Kết quả.** Bản demo hiển thị các ô thẳng hàng khi nhãn xuống dòng.


## [S144] Audit Lịch hẹn, form, responsive và accessibility - 2026-12-11

### Vấn đề
- Audit local hai tab `/bookings` và khung Portal: gradient/bóng cạnh tranh nội dung, tab/ngày/nút lưu cùng màu nổi, form 4 cột desktop/2 cột mobile, nhãn nhỏ, tab cao 35px.
- Trắng trên xanh cũ 4,10:1, đầu gradient sáng 2,99:1; nhãn nhóm trên trắng 3,03:1.
- Vòng rà sau code phát hiện: lỗi blur xuất hiện làm hụt click Lưu; Esc drawer không trả focus; nhãn bottom nav bị cắt sau tăng chữ; media query reduced-motion bị specificity của một transition thắng.

### Giải pháp
- Năm màu gốc, token spacing/chữ, nền phẳng; giữ bố cục khung desktop. Form là ngoại lệ theo yêu cầu: một cột, thứ tự trường và endpoint/payload giữ nguyên.
- Dùng BookingSettingsInput hiện có cho validate blur/submit, không validate input; lỗi hướng dẫn và aria liên kết, submit focus trường sai. Blur sang submit nhường validation cho submit để không mất click.
- Focus-visible rõ, min target 44px, form 48px, loading/disabled/aria-busy/live region. Label tên nhân viên luôn hiện.
- Drawer giữ focus, nền inert, khóa cuộn, đóng trả về nút mở; menu tài khoản Esc cũng trả focus. Nhãn bottom nav được xuống dòng. Reduced motion kiểm computed style và nâng specificity đủ để tắt toàn bộ transition trong khung.
- Tài liệu UI có 5 vấn đề ưu tiên, token, bảng responsive và bảng accessibility trước/sau; `.kiro/design_rules.md` ghi quy chuẩn. Không thêm dependency, không đổi API/DB.

### Test
- Đỏ trước: `settings-validation.spec.ts` báo TS2307 khi helper chưa có. Sau implementation: 4 test qua (hợp lệ, số ngày/sức chứa, ngày/giờ, tên nhân viên).
- Node 24 + Corepack pnpm 10.28: `corepack pnpm -r typecheck` cả 5 gói đạt.
- `corepack pnpm -r test` trên DB local `saas_s137_test`: schema 24, blocks 24, API 318 (có chéo tenant), runtime 42, Portal 197 = **605/605**.
- Chrome local: 390/768/1440 chụp cả danh sách, đầu form, quy tắc; 320/350/1024 kiểm thêm overflow/target. Không tràn ngang; target được đo ≥44px. Danh sách vốn là card, không có table ở trang này.
- Axe-core 4.10.3 thẻ WCAG 2 A/AA, 2.1 AA, 2.2 AA: **0 vi phạm** trên hai tab × ba viewport. Chữ trắng trên xanh mới 5,99:1, chữ chính 14,10:1, chữ lỗi 6,57:1.
- E2E: không báo lỗi trong khi gõ; blur báo/xóa lỗi; submit focus đúng; giờ đóng trước giờ mở bị chặn; PUT thật demo được giữ chậm để kiểm loading/disabled, sau đó lưu thành công, dữ liệu demo giữ 09:00–12:00 và 14 ngày.
- Enter/Esc shop và chuông; drawer Shift+Tab/Tab vòng đầu-cuối và Esc trả focus; reduced-motion computed style 0 phần tử còn animation/transition; không có pageerror.
- Browser pane đã mở lại bản sửa `/bookings?muc=cai-dat` và kiểm ảnh. Ảnh PNG viewport, ẩn riêng Next dev tools khi xuất ảnh; không ghép ảnh mockup.
- Log local: `/tmp/saas-s144-typecheck.log`, `/tmp/saas-s144-tests.log`; script tái chạy trong phiên `/tmp/saas-s144-check.cjs`. [Kết quả máy đọc](saas-docs/images/s144-audit-results.json). [Báo cáo, ảnh và giới hạn](saas-docs/06-ui-web.md#17-audit-lịch-hẹn-s144).

### Kết quả
- Hoàn tất trong phạm vi Lịch hẹn/form và khung dùng chung; demo còn chạy cổng 3200/4100. Chưa commit.
- Không tuyên bố chứng nhận WCAG toàn Portal: chưa kiểm trình đọc màn hình thật, Safari/Firefox và route khác. Kiểu/màu chung có tác động các trang Portal dùng cùng token; không đổi bố cục bảng ở route khác.


## [S145] Bỏ ký tự thừa trong tooltip menu - 2026-12-11
- **Vấn đề:** tooltip nối ký hiệu phím tắt `[` sau tên, người dùng yêu cầu bỏ.
- **Giải pháp:** `Shell.tsx` bỏ hậu tố trong cả “Mở rộng menu” và “Thu gọn menu”; giữ phím tắt và ARIA.
- **Test:** Portal typecheck đạt, 197/197 test đạt. Browser pane hover thấy tooltip “Thu gọn menu”, không còn hậu tố.
- **Kết quả:** hoàn tất, chưa commit.


## [S146] Thống nhất thông báo thao tác - 2026-12-11
- **Vấn đề:** Payments/Alerts báo thành công bằng `.alert` trung tính, thiếu role status; thông báo Payments còn hiện sau khi sửa dữ liệu. Cài lịch hiển thị chữ trần; nhiều block success viết riêng.
- **Giải pháp:** `StatusNotice` chung trong UI: icon xác nhận, màu token, live region polite/atomic, nút đóng tùy chọn. Payments/email đặt sau form (ngoài key), xóa khi sửa/submit; cài lịch dùng cùng component. Chuyển các block success cũ và flash khung sang component, giữ state/nghiệp vụ. ErrorBox, thông tin, cảnh báo, khóa webhook và chuông giữ đúng vai trò; không timer/toast nổi. Nút lưu tài khoản đổi chữ khi đang xử lý.
- **Test:** Portal typecheck và 197/197 test đạt. `/tmp/saas-s146-check.cjs` chạy Chrome: success 1440/390, không tràn ngang, axe component 0 lỗi; đóng success, sửa form xóa success, submit lỗi không hiển thị success; mật khẩu được xóa sau submit. 3 PUT đều bị route mock chặn/fulfill, 0 mutation tài khoản thật, không rotate key/gửi email. Xem ảnh UI mục 18. `git diff --check` đạt. Các thay đổi gói UI không đổi API/data nên không chạy lại integration DB.
- **Kết quả:** hoàn tất và ghi quy tắc trong `.kiro/design_rules.md`, bảng audit trong `saas-docs/06-ui-web.md` mục 18. Chưa commit. Kiểm browser tập trung màn Thanh toán; các màn khác dùng chung component đã typecheck/test, chưa thử lại mọi thao tác nghiệp vụ.


## [S147] Form Thêm lịch cho khách - 2026-12-11
- **Vấn đề:** thiếu nhóm semantic, nhãn chưa có htmlFor/id rõ, ghi chú input một dòng, lỗi chung thay vì lỗi từng field, autocomplete tắt và nút chưa có chữ loading.
- **Giải pháp:** fieldset Lịch hẹn/Thông tin khách, hai cột cho ngày–giờ/tên–điện thoại từ 640px, một cột mobile. Subgrid giữ hàng label/control/error thẳng khi nhãn xuống dòng. Textarea 3 dòng/500 ký tự; autocomplete nhóm khách; * bắt buộc, tùy chọn ghi rõ. Giữ thứ tự và dữ liệu/API hiện có.
- **Validation:** helper shopBookingErrors tái dùng ShopBookingInput, map customer.name/phone; khoảng ngày dùng shopDateRange hiện có. Blur/submit, không onChange. Submit lỗi focus ô đầu; API SLOT_TAKEN/UNAVAILABLE và issues về field, lỗi chung ErrorBox. Thất bại giữ dữ liệu, retry giữ clientRef, latch đồng bộ + disabled chống gửi kép; thành công mới clear unsaved.
- **Skill:** người dùng gắn anthropic-skills nhưng không có ui-ux trong plugin đó; đã báo và dùng evon:ui-ux có sẵn, nhánh component nhỏ. Audit Next/React/CSS + token hiện có; không thêm thư viện, không đổi khung/scrollbar toàn ứng dụng. Quy tắc nghiệp vụ của user ưu tiên giới hạn mockup trong skill. Thêm 5 quy tắc tái sử dụng, không đè form Cài đặt một cột S144.
- **Test:** test mới đỏ TS2305 trước helper; sau sửa 4 case mới qua. Typecheck 5 gói; schema 24, blocks 24, API 318 (gồm chéo tenant), runtime 42, Portal 201 = **609/609**. DB test riêng saas_s137_test; không mutation dữ liệu thật.
- **Browser:** `/tmp/saas-s147-check.cjs` Chrome 375/390/768/1099/1440 không overflow, control ≥44px, label liên kết, axe form 0 lỗi. Kiểm required focus, phone blur rồi sửa, textarea nhiều dòng, loading/disabled, requestSubmit kép chỉ 1 POST, lỗi giữ dữ liệu, retry clientRef không đổi. 2 POST đều mock 409, 0 lịch thật được tạo. Ảnh ở saas-docs/images/s147-add-booking-{390,768,1440}.png; đã xem và kiểm hàng input/lỗi.
- **Probe:** chạy bản tạm của scripts/probe.mjs với phiên test local, chỉ thêm setup đăng nhập/mở form; quick 390/1440. P1 scroll sau click mở form là thao tác kiểm thử, loại false positive. P2 tab Đã hủy ở hàng riêng là ngoài form, ghi S148. Native date/time giữ vì control của dự án; không đổi theo gu mẫu skill. 12 nguyên tắc skill rà theo phạm vi: nhóm/trạng thái/copy/nhịp/màu/không che nội dung/keyboard/mobile được đối chiếu, không thêm section nghiệp vụ hay thư viện mới.
- **Kết quả:** xong; quy tắc `.kiro/design_rules.md` và UI mục 19, chưa commit. Log `/tmp/saas-s147-typecheck.log`, `/tmp/saas-s147-tests.log`, `/tmp/saas-s147-report.json`. Đã xóa file phiên browser tạm sau khi kiểm.


## [S148] Bộ lọc Lịch hẹn mobile - 2026-12-11
- Vấn đề: Đã hủy rớt một mình hàng hai.
- Giải pháp: class booking-filters, lưới hai cột dưới 480px, nút ≥44px; desktop và tab chuyển màn giữ nguyên.
- Test: Portal typecheck và 201/201 test đạt; Browser pane 390×871 thấy hai hàng cân đối, bấm Đã hủy cập nhật selected và trạng thái rỗng.
- Kết quả: đã mở và giữ demo 390px, chưa commit.

### [S148] Kiểm tra bổ sung 375px và 768px — 2026-12-11
- Kiểm trực tiếp trên demo `/bookings`, đo DOM và xem ảnh ở viewport 375×871 và 768×871.
- 375px: lưới 2×2, cả bốn nút rộng 171.5px, cao 44px; vị trí hàng y=376/428, khoảng cách 8px, không lệch hàng.
- 768px: cả bốn nút trên một hàng y=355, cao 44px, khoảng cách 8px; chiều rộng theo nhãn, giữ bố cục hiện tại.
- Cả hai: scrollWidth trang bằng viewport; không nút nào tràn nội dung. Không cần sửa mã. Khôi phục preview 390px theo yêu cầu trước.

## [S149] Không gửi lại thư nhắc cùng giờ hẹn - 2026-12-11
- Vấn đề: thư nhắc đã gửi không được tính khi xếp lại thư sau khi cửa hàng giảm thời gian báo trước.
- Giải pháp: tính thư gửi thành công kể từ lần đổi giờ gần nhất. Thư chưa gửi thành công vẫn được xử lý theo quy tắc cũ.
- Test: hồi quy với Postgres test và đồng hồ giả, trước khi sửa nhận 1 thư thừa, sau sửa nhận 0. Kiểm tra đổi giờ và chéo tenant cũng đạt.
- Kết quả: 5 gói typecheck, 610/610 test (Schema 24, Blocks 24, API 319, Runtime 42, Portal 201), build API/Schema, Runtime và Portal đạt.

## [S150] Tải đúng bộ lọc sau cập nhật lịch - 2026-12-11
- Vấn đề: khi PUT đang chờ, người dùng chuyển từ Đang chờ sang Hoàn thành. PUT kết thúc, hàm cũ gọi GET với filter=open và có thể đè danh sách Hoàn thành.
- Giải pháp: cập nhật tham chiếu hàm tải theo bộ lọc hiện hành; bỏ kết quả cũ sau khi đổi bộ lọc hoặc rời danh sách.
- Test: Chrome 768px, giả lập danh sách và trì hoãn PUT. Trước sửa GET sau PUT dùng open; sau sửa dùng done, giữ nút Hoàn thành được chọn và không hiện lịch của Đang chờ. PUT được giả lập hoàn toàn.
- Kết quả: 5 gói typecheck, 610/610 test (Schema 24, Blocks 24, API 319, Runtime 42, Portal 201), build API/Schema, Runtime và Portal đạt. Dùng DB test cho integration và bản sao riêng cho build.
- Quy tắc: cập nhật AGENTS.md, .kiro/agents.md và .kiro/test_rules.md về ghi nhận phát hiện, kiểm tra trước khi đóng mục và mẫu báo cáo cuối task.

## [S151] Bỏ thư nhắc đã bị đóng trong lô - 2026-12-11
- Vấn đề: giờ hẹn đổi khi thư nhắc cũ đã được nhận trong lô nhưng chưa được soạn.
- Giải pháp: khóa ngắn theo shop khi kiểm tra trạng thái và soạn thư. Bỏ lần nhận đã bị đóng hoặc thay thế. SMTP vẫn chạy ngoài transaction; thư đã bắt đầu gửi không thể thu hồi.
- Test: Postgres test và bộ gửi giả, giữ thư đầu rồi đổi giờ của lịch còn lại. Trước sửa gửi 2 thư trong lô, sau sửa gửi 1 và thư còn lại đến đúng mốc mới.
- Kết quả: typecheck 5 gói, 611/611 test (Schema 24, Blocks 24, API 320, Runtime 42, Portal 201), build Schema/API, Runtime và Portal đạt.

## [S152] Giữ bản nháp SMTP khi gửi thư thử - 2026-12-11
- Vấn đề: lần tải sau khi gửi thử đặt lại dịch vụ SMTP theo cấu hình đã lưu, làm mất ô máy chủ và cổng đang nhập.
- Giải pháp: khi gửi thử xong, chỉ làm mới thời điểm gửi thành công và lỗi gần nhất. Giữ nguyên dữ liệu form đang nhập.
- Test: Chrome 768px, giả lập Gmail đã lưu và nhập máy chủ tùy chỉnh cổng 587. Trước sửa lựa chọn quay về Gmail. Sau sửa dịch vụ, máy chủ và cổng còn nguyên ở cả hai nhánh POST thành công/thất bại; thông tin lần gửi cập nhật. Không gửi email thật.
- Kết quả: typecheck 5 gói, 611/611 test (Schema 24, Blocks 24, API 320, Runtime 42, Portal 201), build Schema/API, Runtime và Portal đạt.

## [S153] Cô lập lỗi của từng tác vụ email - 2026-12-11
- Vấn đề: khi tác vụ báo shop lỗi, lượt chạy kết thúc trước nhắc gia hạn và hóa đơn.
- Giải pháp: xử lý và ghi log lỗi báo shop riêng, tiếp tục hai tác vụ còn lại.
- Test: mô phỏng tác vụ báo shop từ chối; trước sửa tick trả 0, sau sửa hai tác vụ còn lại chạy mỗi tác vụ một lần và tick trả 5.
- Kết quả: 5 gói qua typecheck, 612/612 test (24 Schema, 24 Blocks, 321 API, 42 Runtime, 201 Portal), build Schema/API, Runtime và Portal đạt.

## [S154] Giữ cổng SMTP và nhóm lại form email - 2026-12-11
- Vấn đề: preset chỉ dựa tên máy chủ; lưu một lựa chọn thông báo có thể tự đổi cổng đã lưu. Form dài, các nhóm thao tác chưa tách rõ.
- Giải pháp: xác định preset theo cả máy chủ và cổng. Nhóm cấu hình gửi, sự kiện và xác nhận thay đổi; nhãn liên kết với trường, trạng thái đang lưu/gửi, vùng nhấn 44px. Máy chủ và cổng xếp dọc dưới 640px.
- Test: Chrome với API giả lập, trước sửa PUT gửi cổng 465 thay cho 587; sau sửa giữ 587. Kiểm 390/979px không tràn, cặp ô đúng hàng theo kích thước và các vùng nhấn đạt 44px. Chạy lại kịch bản giữ bản nháp khi gửi thư thử thành công và thất bại.
- Kết quả: typecheck 5 gói, 613/613 test (24 Schema, 24 Blocks, 321 API, 42 Runtime, 202 Portal), build Schema/API, Runtime và Portal đạt.

## [S159] Nút thao tác nhanh trong mẫu cửa hàng mở đúng nhãn - 2026-12-12
- Vấn đề: nút không khai `page` rơi về danh sách hàng/dịch vụ (“Tư vấn”, “Gọi quán”, “Hỗ trợ”, “Flash sale”, “Hàng mới” và 4 nút của spa); “Combo” mở trang Ưu đãi không có combo nào.
- Giải pháp (`saas-api/src/templates/catalog.ts`): đích của nút là bắt buộc (`SystemPage` hoặc `chat_oa`). Không thêm tính năng, không đụng dữ liệu cửa hàng đã tạo.
  - Spa: Đặt lịch → Dịch vụ, Ưu đãi → Ưu đãi, Giới thiệu → Giới thiệu, Tư vấn → chat OA. Bỏ ba nút theo nhóm dịch vụ vì `Link` chỉ lọc được theo danh mục sản phẩm, còn mã dịch vụ chưa có lúc dựng cấu hình.
  - Thời trang: “Hàng mới” → “Sản phẩm” (danh sách xếp theo thứ tự của shop, không theo ngày thêm); Tư vấn → chat OA.
  - F&B: “Combo” → “Ưu đãi”; “Gọi quán” → “Nhắn quán” → chat OA (không có liên kết gọi điện).
  - Siêu thị mini: “Flash sale” → “Sản phẩm”; Hỗ trợ → chat OA.
  - Không dùng “Lịch hẹn” làm nút cho spa vì lúc làm S159 trang đích còn hiện chữ “Đơn hàng” (S160, sửa sau đó).
- Lưu ý: nút chat chỉ mở được trong Zalo và khi shop đã nhập mã Zalo OA; chưa đủ thì khách thấy câu báo lý do (S100). Chưa thử chat thật trong Zalo.
- Test: `saas-api/src/templates/catalog.spec.ts` chốt nhãn và đích của từng nút; trước sửa 4/4 lỗi, sau sửa 4/4 đạt. Xem `/mau/<slug>` của cả 4 mẫu trên Portal local. Tạo shop thử từ 4 mẫu trên database tạm (đã xóa sau khi kiểm), xuất bản và bấm đủ 16 nút trên Runtime: nút trang mở đúng tiêu đề, nút chat báo “Mở Mini App trong Zalo để chat với cửa hàng.”, console không lỗi.
- Kết quả: typecheck 5 gói, 617/617 test (24 Schema, 24 Blocks, 325 API, 42 Runtime, 202 Portal), build đạt. Gộp `main` (có S160) rồi chạy lại: typecheck đạt, 624/624 test (24, 24, 325, 49, 202), build đạt.

## [S160] Tab Lịch hẹn của shop dịch vụ - 2026-12-12
- Vấn đề: tab “Lịch hẹn” của shop dịch vụ dùng chung màn đơn hàng. Chưa có lịch thì tiêu đề “Đơn hàng”, câu “Bạn chưa có đơn nào…” và nút “Xem sản phẩm” mở danh sách rỗng.
- Giải pháp: Runtime không biết mã mẫu nên `saas-apps/src/shop-kind.ts` suy từ dữ liệu: có sản phẩm thì là shop bán hàng (kể cả khi có thêm dịch vụ); không có sản phẩm mà có dịch vụ thì là shop dịch vụ; chưa có món nào hoặc chưa tải xong thì xét thanh điều hướng (có Dịch vụ, không có Sản phẩm/Giỏ hàng). Shop dịch vụ: tiêu đề “Lịch hẹn”, chữ đang tải/trống/lỗi về lịch hẹn, nút “Xem dịch vụ” mở trang Dịch vụ; đã có lịch thì bỏ dòng “chưa có” bên dưới. Shop bán hàng giữ nguyên. Không đụng API/DB.
- Test: `shop-kind.spec.ts` 7 test, đỏ trước khi có mã (chưa có module). Xem trên Runtime local 375px: “Nắng Spa” chưa có lịch (tiêu đề, câu trống, nút mở trang Dịch vụ); “Spa thử bước đầu” đặt một lịch thử LH-SFMXGC trên DB dev rồi mở tab (chỉ còn danh sách lịch); “Sunday Boutique” vẫn “Đơn hàng” / “Xem sản phẩm”. Server local đang chạy là của thư mục chính, nên Runtime của worktree chạy ở cổng 5174 qua proxy tạm, đã tắt và trả lại `.claude/launch.json`.
- Kết quả: typecheck 5 gói đạt, 620/620 test (24 Schema, 24 Blocks, 321 API, 49 Runtime, 202 Portal), build Runtime và Portal đạt.
