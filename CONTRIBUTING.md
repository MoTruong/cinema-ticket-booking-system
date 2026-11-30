# Quy trình Git, Commit & Pull Request

Tài liệu này quy định cách làm việc chung trên repository **Cinema Ticket Booking System** cho toàn bộ 5 thành viên.

## 1. Nguyên tắc chung

- **1 Task Jira = 1 Nhánh Git = 1 Pull Request.**
- **Không push trực tiếp lên `main`.** Mọi thay đổi phải đi qua Pull Request.
- Mỗi PR bắt buộc có **tối thiểu 1 approval** từ reviewer và **CI xanh** trước khi merge.
- Giữ PR gọn, tập trung vào đúng 1 task để dễ review và merge nhanh.
- **Tuyệt đối không commit bí mật** (`.env`, mật khẩu CSDL, JWT secret, API key, SMTP...). Chỉ commit `.env.example`.

## 2. Quy ước đặt tên nhánh

Định dạng chuẩn:

```text
<type>/<MÃ-JIRA>-<mo-ta-ngan-kebab-case>
```

Hoặc (khi chưa có mã Jira): `<type>/<mo-ta-ngan-kebab-case>`.

Các tiền tố (`type`) hợp lệ:

- `feature/` — tính năng mới (ví dụ: `feature/CTBS-8-shared-zod-openapi`)
- `fix/` — sửa lỗi (ví dụ: `fix/CTBS-42-seat-hold-expiry`)
- `chore/` — cấu hình repo, tooling, Docker (ví dụ: `chore/CTBS-2-init-monorepo-git-rules`)
- `docs/` — tài liệu, ERD, đặc tả (ví dụ: `docs/CTBS-7-erd-database-design`)
- `test/` — kiểm thử (ví dụ: `test/CTBS-20-web-vitest-unit-setup`)
- `ci/` — GitHub Actions, pipeline (ví dụ: `ci/CTBS-4-github-actions-pipeline`)
- `refactor/` — tái cấu trúc không đổi hành vi

## 3. Quy ước Commit (Conventional Commits)

Định dạng bắt buộc:

```text
<type>(<scope>): <mô tả ngắn ở dạng mệnh lệnh> [<MÃ-JIRA>]
```

- **Các `type` chuẩn:** `feat`, `fix`, `docs`, `chore`, `test`, `refactor`, `ci`
- **Các `scope` gợi ý:** `repo`, `ts`, `git`, `web`, `shared`, `api`, `payment`, `notification`, `db`, `docker`, `ci`, `security`
- **Ví dụ đạt chuẩn:**
  - `chore(repo): init workspace structure (apps/web, packages/shared, services/*) [CTBS-2]`
  - `chore(ts): add base tsconfig and eslint/prettier config [CTBS-2]`
  - `docs(git): add PR template, commit convention and README.md [CTBS-2]`
  - `feat(shared): define auth and movie zod schemas [CTBS-8]`
- **Tránh:** commit chung chung như `update`, `fix`, `wip`, `test123`.

## 4. Quy trình mở & review Pull Request

1. Cập nhật nhánh `main` mới nhất:
   ```bash
   git checkout main
   git pull origin main
   ```
2. Tạo nhánh mới theo đúng quy ước:
   ```bash
   git checkout -b chore/CTBS-2-init-monorepo-git-rules
   ```
3. Làm việc, chia nhỏ thành các commit rõ ràng và chạy kiểm tra trước khi push:
   ```bash
   npm run check
   npm run build
   npm test
   ```
4. Push nhánh và mở Pull Request vào `main`, điền đầy đủ mẫu PR (`.github/PULL_REQUEST_TEMPLATE.md`) và gắn đúng reviewer theo cặp review chéo:
   - Backend Core (TV1) ↔ Backend DB/Auth (TV4) & DevOps/S2S (TV5)
   - Frontend Khách hàng (TV2) ↔ Frontend Đặt vé/Vận hành (TV3)
   - Hợp đồng OpenAPI (`packages/shared`) cần cả FE và BE cùng review.
5. Chỉ merge sau khi có **approval** và toàn bộ bước CI đều pass.

## 5. Quy ước mã nguồn

- **Ngôn ngữ:**
  - Mã nguồn, tên tệp, bảng/cột CSDL, endpoint API, khóa JSON: **tiếng Anh**.
  - Giao diện người dùng (UI): **tiếng Việt có dấu**.
- **Định dạng & Kiểm tra tĩnh:** TypeScript `strict`, ESLint flat config, Prettier (`npm run format`).
- **Tài liệu:** Mỗi dịch vụ/module đều có `README.md` ngắn mô tả chức năng, endpoint, bảng dữ liệu và cách chạy kiểm thử.
