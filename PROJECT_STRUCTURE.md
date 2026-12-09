# Bản đồ thư mục

Khung chung: `ARCHITECTURE_TEMPLATE.md`. Cách áp dụng và chỗ lệch có chủ đích: ADR-002 trong `saas-docs/decisions.md`.
Một repo, một pnpm workspace (chưa là git repo). Gốc chia theo vai trò: `saas-*`.

```
SaaS-flatform/
├── CLAUDE.md                 quy ước làm việc (đọc đầu tiên)
├── ARCHITECTURE_TEMPLATE.md  khung cấu trúc thư mục chung
├── PROJECT_STRUCTURE.md      file này
├── README.md                 giới thiệu ngắn + lệnh chạy
├── task.md                   trạng thái từng việc + Phát hiện mới (Sxx)
├── proposal.md               kế hoạch trước khi sửa mã
├── decision.md               quyết định, kết quả test, bằng chứng sau khi làm
├── .kiro/                    luật viết mã: agents, backend_sys, design_rules, test_rules
├── .claude/launch.json       cấu hình 3 dev server (api, portal, runtime)
├── .env.example              biến môi trường mẫu (không commit .env)
├── package.json, pnpm-workspace.yaml, pnpm-lock.yaml, tsconfig.base.json
│
├── saas-api/                 NestJS + PostgreSQL (RLS), cổng 4100            (gói "api")
│   ├── src/<feature>/        một nghiệp vụ một thư mục: module, controller, service, *.spec.ts
│   │                         alerts, apps, auth, bookings, content, entitlements, orders, payments,
│   │                         platform, profile, public, setup, templates, wallet
│   ├── src/common/           lỗi chuẩn, giới hạn tần suất, thông báo Zod tiếng Việt, test phân lớp
│   ├── src/db/               DbService (withMerchant) + migrations/0NN_*.sql
│   ├── scripts/              db-setup, seed-demo, seed-content, platform-admin (chạy tay)
│   └── test/                 *.int-spec.ts: integration trên DB test, gồm chéo tenant
│
├── saas-portal/              Next.js 15: trang quản trị chủ shop + BFF, cổng 3200  (gói "portal")
│   ├── app/                  route, chỉ ghép trang; app/api/auth/*, app/api/proxy/[...path] là BFF
│   │                         app/(admin)/: trang quản trị, layout.tsx bọc Shell một lần (URL không có "(admin)");
│   │                         ngoài nhóm: login, quên/đặt lại mật khẩu, xác minh email, invite, mau, pháp lý
│   ├── features/<f>/         một nghiệp vụ: components/ (màn hình) + lib/ (logic thuần, *.spec.ts)
│   │                         alerts, auth, bookings, builder (= API apps), content, entitlements, orders,
│   │                         overview (Tổng quan, chỉ ghép), payments, platform, profile, setup, templates, wallet
│   ├── components/ui/        giao diện dùng chung: ui, PasswordInput, ColorField, IconButton, MediaLibrary, ProductBrand
│   ├── components/layout/    Shell.tsx: khung trang sau đăng nhập (menu, chọn shop, báo đơn mới)
│   ├── lib/                  dùng chung: client API, bff/server (phiên, proxy), csp, env, form, màu, chọn ảnh
│   └── middleware.ts         gắn CSP có nonce cho mỗi lần tải trang
│
├── saas-apps/                Vite + React: Zalo Mini App phía khách, cổng 5173 (gói "runtime")
│   └── src/                  mỗi màn một file *Screen.tsx; logic thuần (cart, booking, navigation…) có spec
│
├── saas-shared/
│   ├── schema/               @saas/schema: Zod cho App Config, khối, nội dung, đơn, lịch, lỗi
│   └── blocks/               @saas/blocks: component khối dùng chung cho Mini App và xem trước trong Portal
│
├── saas-infra/
│   ├── docker-compose.yml    Postgres cho local (tùy chọn)
│   ├── docker/               Dockerfile api, portal, runtime + nginx của runtime (build từ gốc repo)
│   └── deploy/               compose máy chủ, Caddy, backup, khởi tạo role Postgres (README riêng)
│
├── saas-docs/                tài liệu phẳng: mục lục ở saas-docs/README.md
│
└── mẫu-docs/                 tài liệu mẫu của chủ dự án (dự án khác), không thuộc workspace
```

## Đặt file mới ở đâu

| Thêm gì | Đặt ở |
|---|---|
| Endpoint, nghiệp vụ API mới | `saas-api/src/<feature>/`; truy vấn DB nằm trong service, controller chỉ nhận và trả |
| Bảng, cột, policy RLS | `saas-api/src/db/migrations/0NN_<tên>.sql` (số tiếp theo), cập nhật `saas-docs/03-data-model.md` |
| Test integration API | `saas-api/test/<feature>.int-spec.ts` |
| Type, validate dùng chung API/Portal/Mini App | `saas-shared/schema/src/` |
| Khối giao diện Mini App | schema ở `saas-shared/schema/src/blocks.ts`, component ở `saas-shared/blocks/src/` |
| Trang Portal | `saas-portal/app/(admin)/<route>/page.tsx` (cần đăng nhập, có khung Shell) hoặc `saas-portal/app/<route>/page.tsx` (công khai) chỉ ghép; màn hình ở `saas-portal/features/<feature>/components/` |
| Logic thuần của Portal | `saas-portal/features/<feature>/lib/<tên>.ts` + `<tên>.spec.ts`; dùng cho nhiều feature thì `saas-portal/lib/` |
| Component giao diện dùng chung | `saas-portal/components/ui/` |
| Màn Mini App | `saas-apps/src/<Tên>Screen.tsx`, logic thuần `saas-apps/src/<tên>.ts` + spec |
| Dockerfile, compose, sao lưu | `saas-infra/` |
| Tài liệu, ảnh tham chiếu, file mẫu | `saas-docs/` (xem bảng "Mỗi sự thật một chỗ" trong `saas-docs/README.md`) |

Test chặn cấu trúc: `saas-api/src/common/controller-layering.spec.ts` (controller không dùng `DbService`), `saas-portal/lib/structure.spec.ts` (gốc `components/` chỉ có `ui/`, `layout/`).

## Không commit
`node_modules/`, `.next/`, `dist/`, `.data/` (ảnh tải lên local), `.env*` (trừ `.env.example`), `test-results/`, `*.tsbuildinfo`, `saas-infra/deploy/backups/`. Đã có trong `.gitignore`.
