# Quy ước làm việc: SaaS Mini App (dự án riêng)

- Nền tảng no-code tạo Zalo Mini App cho doanh nghiệp, tham chiếu miniapp.vn / builder.miniapp.vn. **Không thuộc PhongNhungTicket**: không dùng chung repo, DB, hạ tầng hay task với PNTicket. Mã từ PNTicket chỉ được sao chép có chọn lọc.
- Tài liệu: `saas-docs/` (mục lục `saas-docs/README.md`: sản phẩm, luật BR, dữ liệu, kiến trúc, API, giao diện, runbook, kế hoạch, ADR, câu hỏi mở). Bản đồ thư mục `PROJECT_STRUCTURE.md`. Tiến độ và phát hiện ghi trong `task.md`.
- Repo do chủ dự án tự tạo (`github.com/dinhxuanhieu97/Project-mini-app`). Nhánh đẩy lên GitHub đặt theo mẫu `hieu_feature-<tên-tính-năng>`, **không chứa chữ "Codex"** (bắt buộc). Chỉ commit, push hay merge khi chủ dự án yêu cầu.
- Quy tắc chi tiết cho mã: `.kiro/agents.md` (cách làm việc), `.kiro/backend_sys.md` (API, DB), `.kiro/design_rules.md` (giao diện), `.kiro/test_rules.md` (test). Quy tắc lệch mã thì ghi phát hiện mới và sửa quy tắc, không làm theo một bên. Cấu trúc thư mục mục tiêu: `ARCHITECTURE_TEMPLATE.md`; cách áp dụng và chỗ lệch có chủ đích: ADR-002 trong `saas-docs/decisions.md` (đổi cấu trúc thư mục phải được chủ dự án duyệt).
- Ba file ghi chép ở gốc: `task.md` = trạng thái từng mục và **Phát hiện mới**; `proposal.md` = kế hoạch trước khi code; `decision.md` = quyết định, kết quả test và bằng chứng sau khi làm (mẫu `## [Sxx] Tên - YYYY-MM-DD`: Vấn đề, Giải pháp, Test, Kết quả).
- Không commit `.env*`, `.next/`, `node_modules/`, `test-results/` hay file chứa mật khẩu, token, secret Zalo/OA, khóa ngân hàng.

## Quy trình từng task
1. Đánh dấu `[~]` mục đang làm trong `task.md`; việc có sửa mã thì ghi kế hoạch vào `proposal.md` trước. Xong thì `[x]` kèm bằng chứng ngắn và trỏ sang mục tương ứng trong `decision.md`.
2. Mọi lỗi, rủi ro hay việc mới phát hiện ghi vào **Phát hiện mới** (mã `Sxx`) trong `task.md`, kèm bằng chứng, ảnh hưởng và bước tiếp theo.
3. Kiểm tra theo phạm vi: task tài liệu thì rà nội dung và liên kết; thay đổi mã thì chạy typecheck, test, và test chéo tenant khi đụng tới dữ liệu. Không dùng DB production để kiểm thử.
4. Kết thúc task, báo cáo đủ 3 mục **Block on me**, **Change**, **Found** (ghi **Không có** nếu mục trống).

## Điều kiện hoàn tất mỗi task

- Đọc `task.md` trước khi bắt đầu. Đánh dấu `[~]` cho từng mục đang làm và ghi mọi việc mới phát hiện vào **Phát hiện mới** kèm bằng chứng, ảnh hưởng và bước tiếp theo.
- Sửa từng lỗi. Chạy typecheck, toàn bộ test và các lệnh build có trong workspace. Chỉ đánh dấu `[x]` và chuyển sang mục sửa tiếp theo khi tất cả đều đạt. Ghi kết quả và bằng chứng vào `decision.md`.
- Khi được giao rà soát nhiều service bằng subagent, giao đúng một service cho mỗi subagent và yêu cầu chỉ đọc service đó. Agent chính kiểm chứng từng báo cáo rồi tổng hợp bảng gồm service, mức ảnh hưởng và vị trí bằng chứng.
- Khi kết thúc mỗi task, báo cáo theo ba heading sau. Nếu mục nào không có nội dung, ghi “Không có”.

```markdown
## Block on me

## Change

## Found
```
