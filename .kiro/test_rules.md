# Test Rules – SaaS Mini App

> Đối chiếu với mã ngày 07/12/2026 (S96). Quy tắc nào lệch mã thì sửa quy tắc hoặc ghi phát hiện mới, không làm theo một bên.

## Mục tiêu
- Mọi logic thuần (không phụ thuộc DOM/network/DB) phải có unit test.
- API endpoint phải có integration test dùng Supertest với server chạy trong tiến trình, trên DB test thật (không mock DB).
- Không test implementation detail: test behavior từ góc độ caller.
- Viết test **trước** khi sửa (test phải fail trước, pass sau). Ghi cả lần fail vào `decision.md`.

## Framework
Cả 5 gói dùng **Jest** (`ts-jest`).

| Package  | Môi trường | Test đặt ở đâu | Ghi chú |
|----------|------------|----------------|---------|
| `@saas/schema` | node | `saas-shared/schema/src/**/*.spec.ts` | |
| `@saas/blocks` | node | `saas-shared/blocks/src/**/*.spec.tsx` | Vẽ bằng `renderToStaticMarkup`, không có DOM |
| `api` | node | unit: `saas-api/src/**/*.spec.ts`; integration: `saas-api/test/*.int-spec.ts` | Integration chạy tuần tự (`maxWorkers: 1`), helper ở `saas-api/test/helpers.ts` |
| `runtime` | node | `saas-apps/src/**/*.spec.ts` | `tsconfig.jest.json` (CommonJS) |
| `portal` | node | `saas-portal/lib/**/*.spec.ts`, `saas-portal/features/**/*.spec.ts` | Chưa có test component; logic tách ra `lib/` của feature để test được. `lib/structure.spec.ts` chặn file màn hình ở gốc `components/` |

## Quy tắc đặt tên file test
- Unit test: đặt cạnh file nguồn, tên `*.spec.ts` / `*.spec.tsx`.
- Integration test API: `saas-api/test/<feature>.int-spec.ts`.
- Không tạo thư mục `__tests__/`.

## Coverage tối thiểu
- Logic parse/validate (schema, builder, cart, navigation): phủ mọi nhánh (chưa đo tự động, kiểm khi review).
- API endpoint: mỗi route ít nhất 1 happy path + 1 error path.
- Route đụng dữ liệu shop: thêm test chéo tenant (shop A không đọc/sửa/xóa được dữ liệu shop B) và test quyền (STAFF bị từ chối khi route chỉ cho OWNER/ADMIN).
- Component React: chỉ test khi có logic điều kiện; không snapshot layout thuần.

## Test không được làm
- Không gọi network thật (mock `fetch` bằng `jest.fn()`, hoặc Supertest với server trong tiến trình).
- Không phụ thuộc thứ tự chạy test.
- Không dùng `setTimeout` thật: dùng `jest.useFakeTimers()`.
- Không snapshot ảnh/SVG động.
- Không dùng DB dev hay production; chỉ `saas_miniapp_test`.

## Viết test
- Mô tả bằng tiếng Việt: `it('trả về lỗi khi thiếu merchantId')`.
- Nhóm theo feature: `describe('loadLaunch')`, `describe('deriveForm – header block')`.
- Mỗi `it` một behavior. Dùng `describe` lồng nhau khi cần chia happy/error path.
- Setup trong `beforeEach`; integration gọi `resetDb` trước mỗi test.

## Chạy test (Node 24: `export PATH=$HOME/.nvm/versions/node/v24.14.0/bin:$PATH`)
```bash
pnpm typecheck                  # tsc mọi gói
pnpm test                       # mọi gói
pnpm --filter api test          # api: unit + integration
pnpm --filter portal test
pnpm --filter @saas/schema test
# một file integration:
cd saas-api && npx jest --selectProjects integration --runTestsByPath test/media-manage.int-spec.ts
```

## Ghi kết quả
- Trước khi đóng một issue hoặc chuyển sang sửa lỗi tiếp theo, chạy typecheck, toàn bộ test và build. Ghi số test đạt/lỗi từng gói và kết quả build vào `decision.md`. Chỉ đánh dấu `[x]` trong `task.md` khi tất cả đều đạt.
- Test fail không liên quan issue đang làm: ghi là có sẵn (kèm bằng chứng), mở mã phát hiện mới trong `task.md`, không sửa lẫn vào issue đang làm.

## Mock conventions
- API integration: Postgres test `saas_miniapp_test`, biến môi trường `TEST_DATABASE_URL` (mặc định `postgres://saas_app:…@localhost:5432/saas_miniapp_test`), role `saas_app` không bypass RLS. Không dùng SQLite (không có RLS nên không test được tách tenant).
- Portal/runtime: mock `fetch` bằng `jest.fn()`.
- Zalo SDK: runtime chưa cài `zmp-sdk`; cầu nối `saas-apps/src/zmp.ts` đọc `window.zmp`, test bằng cách gán `globalThis.window` giả. Khi cài `zmp-sdk` thì mock bằng `jest.mock('zmp-sdk')`.
