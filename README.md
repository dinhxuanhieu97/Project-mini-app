# SaaS Zalo Mini App

Nền tảng no-code cho doanh nghiệp tạo Zalo Mini App. Một Mini App chung, cấu hình theo từng shop; chủ shop dựng giao diện và quản lý bán hàng, đặt lịch, thanh toán ở Portal.

| Thư mục | Là gì |
|---|---|
| [`saas-api/`](saas-api) | API NestJS + PostgreSQL (RLS), cổng 4100 |
| [`saas-portal/`](saas-portal) | Portal Next.js cho chủ shop (Builder, nội dung, đơn, lịch…), cổng 3200 |
| [`saas-apps/`](saas-apps) | Zalo Mini App phía khách (Vite + React), cổng 5173 |
| [`saas-web/`](saas-web) | Trang giới thiệu cho khách hàng (Next.js xuất tĩnh), cổng 3300 |
| [`saas-shared/`](saas-shared) | `@saas/schema` (Zod) và `@saas/blocks` (khối giao diện) dùng chung |
| [`saas-infra/`](saas-infra) | Dockerfile, compose triển khai, sao lưu |
| [`saas-docs/`](saas-docs/README.md) | Tài liệu: sản phẩm, luật, dữ liệu, kiến trúc, API, giao diện, runbook, ADR |

Bản đồ chi tiết: [`PROJECT_STRUCTURE.md`](PROJECT_STRUCTURE.md). Quy ước làm việc: [`CLAUDE.md`](CLAUDE.md).

## Chạy nhanh

```bash
pnpm install
pnpm db:setup
pnpm test
pnpm dev:api        # rồi pnpm dev:runtime, pnpm dev:portal ở terminal khác
pnpm seed:demo      # shop demo "Luna Spa"
```

Hướng dẫn đầy đủ (yêu cầu Node/Postgres, biến môi trường, xem Mini App và Portal): [`saas-docs/07-runbook.md`](saas-docs/07-runbook.md). Gọi API: [`saas-docs/05-api.md`](saas-docs/05-api.md). Triển khai: [`saas-infra/deploy/README.md`](saas-infra/deploy/README.md).
