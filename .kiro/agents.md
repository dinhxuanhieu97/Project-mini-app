# Agents.md - Hướng dẫn làm việc với AI Agents trong dự án SaaS Mini App

> Đối chiếu với mã ngày 07/12/2026 (S96). Quy ước chung (báo cáo, commit, bí mật) ở `CLAUDE.md`; file này chi tiết cho mã.

## Nguyên tắc chung khi làm việc với Claude/AI

1. **Đọc hiểu codebase trước khi thay đổi**: Luôn dùng context-gatherer hoặc đọc file liên quan trước khi implement thay đổi.

2. **Mã phải chạy được ngay**: Mọi thay đổi phải pass `pnpm typecheck` và `pnpm test` trước khi báo xong (dùng Node 24, xem `test_rules.md`).

3. **Test-driven approach**: 
   - Đọc test cũ để hiểu hành vi mong đợi
   - Viết test cho tính năng mới TRƯỚC KHI code
   - Chạy test sau mỗi thay đổi

4. **Monorepo awareness**: 
   - Dự án dùng pnpm workspace
   - Có 3 apps: api (NestJS), portal (Next.js), runtime (Vite + React)
   - Có 2 packages: `@saas/blocks` (UI components dùng chung cho runtime và xem trước trong Portal), `@saas/schema` (Zod types)
   - Thay đổi packages ảnh hưởng đến cả 3 apps (API nạp thẳng mã nguồn `src/` của `@saas/schema`)

5. **Migration và database**: 
   - Mọi thay đổi schema phải có migration SQL
   - Đặt ở `saas-api/src/db/migrations/`, đánh số tuần tự 3 chữ số (`024_name.sql`)
   - Không sửa migration đã chạy; muốn đổi thì thêm migration mới
   - Test migration bằng `pnpm db:setup` trên DB local trước

6. **API conventions**:
   - Manage API: `/v1/manage/*` (cần auth, có RLS)
   - Public API: `/v1/public/*` (không đăng nhập, xác định shop bằng `merchantId`)
   - Auth: `/v1/auth/*`; quản trị nền tảng: `/v1/platform/*`
   - Lỗi trả về dạng `{ code, message, issues? }` (xem `backend_sys.md`)

7. **Portal/Builder**:
   - Portal là Next.js BFF - token nằm trong cookie HttpOnly, trình duyệt gọi `/api/proxy/*`
   - Gọi API từ component bằng `api()` trong `lib/client.ts`, luôn truyền `merchantId` (gửi header `x-merchant-id`); không gọi `fetch` thẳng
   - Builder sinh form từ schema (saas-shared/schema)
   - Chia theo nghiệp vụ: `features/<feature>/{components,lib}` (tên trùng feature API; `builder` ứng với `apps`, `overview` là trang Tổng quan chỉ ghép). Dùng chung: `components/ui/`, `components/layout/Shell.tsx`, `lib/` (client, bff, server, phiên, form, màu, ảnh). `app/` chỉ định tuyến và ghép trang; trang sau đăng nhập nằm trong `app/(admin)/`, khung `Shell` chỉ bọc ở `app/(admin)/layout.tsx`, page không tự bọc (test `lib/structure.spec.ts`)
   - Preview dùng chung component với runtime (saas-shared/blocks)

8. **Runtime**:
   - SPA thuần, không dùng react-router
   - Navigation là stack tự quản
   - Chỉ giỏ hàng lưu localStorage theo merchantId (`cart.ts`); dữ liệu khác tải lại từ API

9. **Tuân thủ các issue đã đóng**: Không làm lại vấn đề đã được giải quyết trong task.md.

10. **Ghi chép đầy đủ** (phân vai 3 file ở gốc):
    - `task.md`: trạng thái từng mục (`[ ]`, `[~]`, `[x]`) và **Phát hiện mới** (mã `Sxx`)
    - `proposal.md`: kế hoạch trước khi code
    - `decision.md`: quyết định, kết quả test và bằng chứng sau khi làm
    - Format: `## [SXX] Tên issue - YYYY-MM-DD`
    - Gồm: Vấn đề, Giải pháp, Test, Kết quả

## Workflow khi nhận task

1. **Phân tích task** (`task.md` hoặc yêu cầu mới)
2. **Gather context**: Dùng context-gatherer nếu chưa rõ kiến trúc
3. **Đọc test hiện có**: Hiểu behavior mong đợi
4. **Viết proposal**: Ghi vào `proposal.md` với plan chi tiết
5. **Implement**: Code + test song song
6. **Verify**: Chạy typecheck, toàn bộ test và mọi lệnh build của workspace
7. **Document**: Ghi kết quả vào `decision.md`, cập nhật từng mục trong `task.md` và báo cáo theo ba heading trong `AGENTS.md`. Chỉ đóng mục khi các kiểm tra đều đạt.

## Các agent chuyên biệt

Tên agent dưới đây là của Kiro. Với Claude Code, dùng công cụ tìm/đọc mã tương đương; không có thì tự đọc mã.

- **context-gatherer**: Phân tích codebase, trace execution paths
- **semantic_reviewer**: Review code changes, kiểm tra behavior
- **introspect**: Trả lời câu hỏi về Kiro tool (không phải code project)

## Lưu ý đặc thù của dự án này

- **Zalo Mini App**: Tuân thủ các ràng buộc từ ADR-001 (xem `saas-docs/decisions.md`)
- **Multi-tenant**: Mọi data có `merchant_id`, RLS được bật
- **Data locality**: Production phải lưu dữ liệu tại VN (S04)
- **Chưa có Zalo SDK**: Runtime hiện chạy web; cầu nối `zmp.ts` đọc `window.zmp`, chưa cài `zmp-sdk`/`zmp-ui` (S16, S100)
- **Ảnh đang lưu trên đĩa máy API** (`MEDIA_DIR`, mặc định `saas-api/.data/media`); kho lưu trữ ngoài chưa làm (S23)
- **Một tiến trình**: giới hạn tần suất (`IpLimiter`) và khóa làm mới token Portal nằm trong RAM; chạy nhiều bản cần Redis (S24)

## Anti-patterns cần tránh

❌ Thay đổi nhiều file cùng lúc không có test
❌ Copy-paste code từ external sources mà không hiểu
❌ Thêm dependencies mới mà không thảo luận trước
❌ Bỏ qua typecheck errors
❌ Commit/push khi chủ dự án chưa yêu cầu; commit thẳng lên main (nhánh theo mẫu `hieufeature_<tên>` trong `CLAUDE.md`). Hiện thư mục chưa là git repo.
❌ Ghi đè file mà chưa đọc nội dung cũ
❌ Làm task không có trong plan mà chưa thảo luận

## Checklist trước khi hoàn thành task

- [ ] `pnpm typecheck` pass cho tất cả packages
- [ ] `pnpm test` pass 100%
- [ ] Migration (nếu có) đã test bằng `pnpm db:setup`
- [ ] Đụng dữ liệu shop: có test chéo tenant
- [ ] Đổi giao diện: đã xem trên trình duyệt (Browser pane), không có lỗi console mới
- [ ] Có test cho code mới
- [ ] Không có console.log/debugger thừa
- [ ] Code theo style hiện có (đọc file tương tự trước)
- [ ] Ghi kết quả vào decision.md
- [ ] Cập nhật task.md nếu cần
