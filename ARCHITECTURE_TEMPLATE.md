# Khung kiến trúc dự án dùng chung

> **Dành cho AI Agent.** Tài liệu này mô tả một cấu trúc thư mục và kiến trúc chuẩn.
> Nhiệm vụ của bạn: đọc dự án hiện có, đối chiếu với khung này, rồi **đề xuất** cách sắp xếp lại.
> Làm theo mục 8 "Quy trình sắp xếp lại". Không xoá, không đổi tên hàng loạt khi người dùng chưa duyệt kế hoạch.
>
> Các tên trong `<ngoặc nhọn>` là chỗ thay bằng tên thật của dự án đang xét.

---

## 1. Tổng quan kiến trúc

Dự án tách thành **ba repo độc lập** và một thư mục triển khai, đặt chung dưới một thư mục làm việc (workspace):

| Phần | Vai trò |
|---|---|
| `<tên>-backend` | API stateless. Toàn bộ nghiệp vụ, kiểm tra dữ liệu, tính toán. |
| `<tên>-app` | Monorepo frontend: web (kiêm BFF), mobile, gói dùng chung. |
| `<tên>-docs` | Nguồn sự thật nghiệp vụ: đặc tả, luật, mô hình dữ liệu, API, quyết định kiến trúc. |
| `deploy/` | Chạy cả cụm trên một máy chủ (container + reverse proxy). |

### 1.1 Luồng request

```
 Người dùng
    │
    ├── Trình duyệt ──HTTPS + cookie phiên──┐
    │                                       ▼
    │                         ┌──────────────────────────┐
    │                         │  Web app (SSR) + BFF     │  giữ phiên, OAuth,
    │                         │  /api/auth/*  /api/be/*  │  proxy kèm access token
    │                         └────────────┬─────────────┘
    └── Mobile app ──HTTPS + Bearer token──┤
                                           ▼
                         ┌──────────────────────────────┐
                         │  Backend API (stateless)     │
                         │  middleware xác thực          │
                         │  → handler → service → repo  │
                         └────────────┬─────────────────┘
                                      ▼
                         ┌──────────────────────────────┐
                         │  Lưu trữ / dịch vụ ngoài      │  DB, file, API bên thứ ba
                         └──────────────────────────────┘
```

```mermaid
flowchart TD
    U[Người dùng] --> B[Trình duyệt]
    U --> M[Mobile app]
    B -->|HTTPS + cookie phiên| W[Web app + BFF]
    W -->|proxy /api/be/* + access token| API[Backend API]
    M -->|HTTPS + Bearer token| API
    API --> MW[Middleware xác thực]
    MW --> H[Handler v1]
    H --> S[Service - nghiệp vụ]
    S --> R[Repository - port]
    R --> ST[(Lưu trữ / dịch vụ ngoài)]
    S --> AU[Audit log]
```

### 1.2 Bốn mặt phẳng trách nhiệm

Chia code theo **trách nhiệm**, không phải theo tiến trình. Ba mặt phẳng đầu thường chạy chung trong một tiến trình backend.

```mermaid
flowchart LR
    subgraph Client
      SEC[Security Plane<br/>mã hoá phía client, phiên BFF]
    end
    subgraph Backend
      CTRL[Control Plane<br/>tính toán, đối soát, báo cáo]
      LED[Domain Plane<br/>vòng đời các thực thể nghiệp vụ]
      STO[Storage Plane<br/>adapter lưu trữ, schema, khoá, audit]
    end
    SEC --> CTRL --> LED --> STO
```

| Mặt phẳng | Làm gì | Đặt ở đâu |
|---|---|---|
| **Storage** | Đọc/ghi nơi lưu trữ, kiểm tra schema, sinh ID, khoá lạc quan, ghi audit | `internal/<adapter>/`, `internal/store-core/`, `internal/audit/` |
| **Domain** | CRUD và vòng đời từng thực thể nghiệp vụ | `internal/<feature>/` |
| **Control** | Tính toán thuần, đối soát, báo cáo, nhập dữ liệu hàng loạt | `internal/<report>/`, `internal/importer/` |
| **Security** | Xác thực, phiên, mã hoá dữ liệu nhạy cảm | BFF `app/api/auth`, `lib/<crypto>/`, `internal/middleware/auth` |

---

## 2. Thư mục workspace

```
<workspace>/
├── <tên>-backend/         repo git
├── <tên>-app/             repo git
├── <tên>-docs/            repo git
├── deploy/                compose + reverse proxy + .env.example + README
├── .claude/agents/        định nghĩa subAgent: backend, frontend, reviewer
├── CLAUDE.md / AGENTS.md  quy ước làm việc chung (lệnh test, báo cáo, luật commit)
├── task.md                việc đang làm / đã xong / phát hiện mới
└── PROJECT_STRUCTURE.md   bản đồ thư mục của chính dự án
```

---

## 3. Backend — feature-first

Mỗi nghiệp vụ là **một package** chứa đủ các lớp của nó. Không gom theo lớp kiểu `controllers/`, `services/`, `models/` ở cấp gốc.

```
<tên>-backend/
├── cmd/
│   ├── server/            entrypoint HTTP: đọc config, wire feature, đăng ký route
│   ├── worker/            tiến trình nền (job, cron, consumer)
│   └── cli/               công cụ quản trị
├── internal/
│   ├── <feature>/                 một nghiệp vụ
│   │   ├── entity.go              struct domain thuần
│   │   ├── repository.go          interface (port) khai báo trong chính feature
│   │   ├── service.go             nghiệp vụ, tạo entity, map entity → DTO
│   │   ├── service_test.go
│   │   ├── store.go               cài đặt repository (nếu riêng feature)
│   │   └── v1/
│   │       ├── dto.go             request model + response DTO
│   │       ├── handler.go         adapter HTTP: bind → gọi service → trả DTO
│   │       └── handler_test.go
│   ├── <storage-adapter>/         client lưu trữ/dịch vụ ngoài dùng chung
│   ├── <store-core>/              lõi lưu trữ: cache, schema, ID, khoá lạc quan
│   ├── audit/                     nhật ký thay đổi
│   ├── importer/                  nhập dữ liệu hàng loạt
│   ├── middleware/<tên>/          middleware (xác thực, ghi chú request…)
│   ├── shared/<tên>/              type thuần domain dùng chung (không import HTTP/DB)
│   └── client/<đích>/             gọi service khác / bên thứ ba
├── api/
│   ├── openapi.yaml               hợp đồng API — có test kiểm đồng bộ với route
│   └── <bộ request mẫu>/
├── application-config/            config theo môi trường + example.config.json
├── deploy/                        Dockerfile, entrypoint
├── docs/architecture.md           vì sao chọn kiến trúc, vai trò từng lớp
├── Makefile                       run, test, lint, build, release
└── README.md, CHANGELOG.md, CONTRIBUTING.md
```

**Luật phụ thuộc**

```
handler (v1) ──▶ service ──▶ repository (interface)
                                  ▲
                    store / adapter (cài đặt)
```

- `handler` không chứa nghiệp vụ; chỉ bind, gọi service, trả kết quả hoặc lỗi.
- `service` không biết HTTP.
- `shared/` không import framework HTTP hay driver DB.
- Feature không import thẳng nội bộ của feature khác; dùng interface hoặc `shared/`.
- Thành công: một envelope chung (`{data}` cho một bản ghi, `{data, page}` cho danh sách). Lỗi: HTTP status thật + Problem Details (RFC 9457).

---

## 4. Frontend — monorepo

```
<tên>-app/
├── apps/
│   ├── web/
│   │   ├── src/app/                   route (file-based routing)
│   │   │   ├── login/                 đăng nhập
│   │   │   ├── <khu-vực>/…            các trang, chỉ ghép component từ features
│   │   │   └── api/                   BFF
│   │   │       ├── auth/{login,callback,logout,me}
│   │   │       └── be/[...path]       proxy sang backend, gắn token từ phiên
│   │   ├── src/features/<feature>/    màn hình + hook + view-model của một nghiệp vụ
│   │   │   ├── components/
│   │   │   └── lib/                   logic thuần, có *.test.ts cạnh code
│   │   ├── src/lib/                   phiên, OAuth, proxy, format, xử lý lỗi ghi, crypto
│   │   ├── src/components/ui/         component giao diện dùng chung
│   │   ├── test/                      bộ nạp test
│   │   └── e2e/                       test E2E, backend giả lập trong trình duyệt
│   └── mobile/
│       ├── app/(tabs)/                màn theo tab
│       └── src/
├── shared/src/                        gói dùng chung web + mobile
│   ├── env.ts                         bảng môi trường — nguồn duy nhất của endpoint
│   ├── api.ts                         client gọi backend + hàm gọi từng API
│   ├── types.ts                       type khớp DTO backend
│   └── tokens.ts                      màu, spacing, font
├── scripts/                           script kiểm tra riêng (chặn trường nhạy cảm…)
├── turbo.json, pnpm-workspace.yaml, tsconfig.base.json
└── Dockerfile, .dockerignore, .env.example
```

**Luật**

- `app/` chỉ định tuyến và ghép trang; logic nằm ở `features/`.
- Tên thư mục trong `features/` **trùng tên feature backend** để dễ lần theo đầu–cuối.
- Trình duyệt không gọi thẳng backend; mọi request đi qua BFF `/api/be/*`.
- Đổi môi trường bằng một biến (`APP_ENV`), không sửa từng URL.

---

## 5. Docs repo

```
<tên>-docs/
├── README.md              việc gì đọc file nào
├── 01-product.md          sản phẩm, người dùng, phạm vi
├── 02-rules.md            luật nghiệp vụ có mã (BR-xxx) để code trích dẫn
├── 03-data-model.md       thực thể, bảng, cột
├── 04-architecture.md     kiến trúc, bảo mật, đồng bộ
├── 05-api.md              đặc tả API
├── 06-ui-web.md, ui-mobile.md
├── 07-runbook.md          vận hành, xử lý sự cố
├── 08..NN-<mốc>.md        kế hoạch theo mốc phát hành
├── decisions.md           ADR: quyết định, lý do, đánh đổi
└── open-questions.md      câu hỏi chưa chốt
```

Thứ bậc sự thật: `product → rules → data-model` là gốc; `architecture`, `api`, `ui` dẫn xuất từ đó. Lệch nhau thì sửa file dẫn xuất.

---

## 6. Triển khai

```
Internet ─443─▶ reverse proxy (HTTPS tự động) ─▶ web:3000 ─▶ backend:8080 ─▶ lưu trữ
```

- Chỉ reverse proxy mở cổng 80/443; backend chỉ nằm trong mạng nội bộ.
- Image không chứa `.env`; bí mật vào qua biến môi trường.
- Backend có cache trong RAM thì chỉ chạy một bản, hoặc chuyển cache ra ngoài trước khi scale.

---

## 7. Quy ước chung

| Mục | Quy ước |
|---|---|
| Xong việc | Chỉ tính xong khi test pass ở mọi repo bị đụng tới (unit, lint, type-check, E2E) |
| Theo dõi | Mọi việc ghi ở `task.md`; việc phát hiện thêm ghi ngay vào mục Phát hiện, kèm ngày và `file:dòng` |
| Dữ liệu nhạy cảm | Chỉ nằm ở một cột/trường; không in ra log hay phản hồi; hiển thị dạng che |
| Commit | Chỉ commit khi người dùng duyệt; không tự push |
| Hợp đồng API | `openapi.yaml` cập nhật cùng lúc với handler; có test kiểm đồng bộ |
| Test | `*_test.go` / `*.test.ts` đặt cạnh code được test |

---

## 8. Quy trình sắp xếp lại (dành cho AI Agent)

1. **Khảo sát, chỉ đọc.** Liệt kê thư mục tới độ sâu 3, đọc README, file cấu hình build và entrypoint. Ghi ra: ngôn ngữ, framework, lệnh test, các nghiệp vụ đang có.
2. **Lập bảng đối chiếu**, mỗi dòng là một thư mục hoặc file hiện có:

   | Vị trí hiện tại | Thuộc phần nào trong khung | Vị trí đề xuất | Lý do |
   |---|---|---|---|

3. **Đánh dấu chỗ lệch**: logic nằm trong handler/route, feature import chéo nội bộ, code gom theo lớp thay vì theo feature, endpoint viết cứng, thiếu hợp đồng API, thiếu test.
4. **Đề xuất kế hoạch theo từng bước nhỏ.** Mỗi bước chuyển một feature, chạy test được ngay sau bước đó. Ưu tiên: (a) tách feature, (b) tách handler/service/repository, (c) gom code dùng chung, (d) bổ sung docs và hợp đồng API.
5. **Chờ người dùng duyệt** rồi mới di chuyển file. Dùng lệnh di chuyển có giữ lịch sử của git (`git mv`), sửa import, chạy lại toàn bộ test sau mỗi bước.
6. **Không ép khung lên chỗ không hợp.** Dự án không có mobile thì bỏ `apps/mobile`; không có BFF thì ghi rõ lý do. Phần nào bỏ qua thì ghi vào báo cáo.
7. **Báo cáo** gồm: việc cần người dùng quyết, những gì đã đổi (kèm kết quả test), những gì mới phát hiện.
