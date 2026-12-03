# Cinema Ticket Booking System

Nền tảng đặt vé xem phim trực tuyến cho chuỗi rạp chiếu phim tại Việt Nam, xây dựng theo kiến trúc hướng dịch vụ (**SOA**) với **TypeScript**, **React 19 SPA**, **3 dịch vụ Express 5**, **PostgreSQL 17** và **Mailpit**.

## Cấu trúc Monorepo

Repository sử dụng **npm workspaces** với các thành phần sau:

```text
.
├── apps/
│   └── web/               # @ctbs/web — Front-end SPA (React 19, Vite, Tailwind 4, shadcn/ui)
├── packages/
│   └── shared/            # @ctbs/shared — Zod 4 schemas, DTO types & OpenAPI 3.1 generator
├── services/
│   ├── api/               # @ctbs/api — Dịch vụ lõi (rạp, phim, suất chiếu, đặt vé, SSR share)
│   ├── payment/           # @ctbs/payment — Dịch vụ thanh toán giả lập & HMAC webhook
│   └── notification/      # @ctbs/notification — Dịch vụ email & vé điện tử QR (Mailpit)
├── docs/                  # Tài liệu yêu cầu & thiết kế dùng chung
├── .github/               # PR template & GitHub Actions workflows
├── AGENT.md               # Ràng buộc kỹ thuật & bảo mật bắt buộc của đồ án
├── CONTRIBUTING.md        # Quy trình Git, nhánh, Conventional Commits & PR review
├── eslint.config.mjs      # Cấu hình ESLint 9 (flat config + typescript-eslint)
├── tsconfig.base.json     # Cấu hình TypeScript nền (strict, ES2023, NodeNext)
└── package.json           # Root npm workspaces & scripts
```

## Yêu cầu môi trường

- **Node.js:** `>= 22.0.0` (LTS — xem `.nvmrc`)
- **npm:** `>= 10.0.0`
- **Docker & Docker Compose:** dùng để chạy toàn bộ hệ thống (PostgreSQL 17, Mailpit, 3 dịch vụ + SPA) ở bước tiếp theo.

## Cài đặt & lệnh cơ bản ở thư mục gốc

```bash
# Cài đặt toàn bộ dependencies cho monorepo
npm ci

# Kiểm tra format (Prettier), lint (ESLint) và kiểu dữ liệu (TypeScript)
npm run check

# Chạy từng kiểm tra riêng lẻ
npm run format:check
npm run format
npm run lint
npm run lint:fix
npm run typecheck

# Build và chạy test cho các workspace
npm run build
npm test
```

## Kiểm tra Pull Request bằng GitHub Actions

Workflow **Pull Request CI** chạy khi mở, mở lại hoặc cập nhật commit trên PR
vào `main`, khi push hoặc merge vào `main`, và khi được kích hoạt thủ công.
Bảy job chạy song song trên Ubuntu với Node.js 22 từ `.nvmrc` và cài
dependencies theo lockfile ở thư mục gốc. Mỗi PR hoặc ref giữ lần chạy mới nhất.

Chạy các lệnh sau ở thư mục gốc trước khi mở PR:

```bash
npm ci
npm run check
npm run build
npm test
npm run lint:openapi
npm audit --audit-level=high --include=dev
```

- **Format check**, **Typecheck** và **ESLint** chạy riêng trong CI.
  **Build** chạy script build của các workspace có cấu hình script này.
- **Vitest** chạy một lần, tự tìm test trong monorepo và yêu cầu tối thiểu
  60% line coverage trong `services/api/src`. Migration, seed và tệp khai báo
  kiểu được loại khỏi phép đo unit test. Kiểm thử tích hợp migration và seed
  vẫn cần PostgreSQL thật. CI lưu báo cáo HTML, nếu có, thành artifact
  `api-coverage`. Smoke test luôn import entrypoint của từng workspace.
  Hai ca HTTP health của Core API chạy khi có factory `createApp()` từ PR #8.
- **OpenAPI lint** kiểm tra ba đặc tả trong `redocly.yaml`. Skeleton 3.1 mô
  tả contract `GET /health` của PR #8. Runtime của endpoint được đưa vào qua
  PR đó. Đường dẫn đầu ra của Core API là `services/api/openapi.yaml`.
  Khi `@ctbs/shared` có generator từ Zod schema, thêm script
  `generate:openapi` để sinh đúng tệp này và chạy trước `npm run lint:openapi`
  trong CI. Hiện CI lint trực tiếp ba đặc tả.
- **Security audit** kiểm tra dependencies của cả monorepo, bao gồm dev
  dependencies. Job thất bại khi có lỗ hổng high/critical hoặc khi npm không thể
  hoàn tất audit. Xem log để phân biệt cảnh báo bảo mật với lỗi registry.

Mở tab **Checks** của PR hoặc chọn **Pull Request CI** trong tab **Actions**
để xem log của từng job. Khi có lỗi, chạy lại lệnh tương ứng ở local và push
commit sửa lỗi vào cùng nhánh PR. Nếu nhóm cần bắt buộc CI trước khi merge,
quản trị viên có thể thêm bảy job trên làm required status checks của `main`
trong branch protection hoặc ruleset sau khi GitHub ghi nhận lần chạy đầu tiên.

## Biến môi trường

- Tuyệt đối **không** commit tệp `.env` hoặc bất kỳ chuỗi bí mật nào (mật khẩu CSDL, JWT secret, API key, SMTP...).
- Không đặt bí mật trong biến `VITE_*` vì sẽ bị đóng gói vào bundle phía client.
- Danh sách đầy đủ biến môi trường mẫu được cung cấp tại [`.env.example`](./.env.example).

## Tài khoản demo theo vai trò

Hệ thống hỗ trợ 5 vai trò bắt buộc (`guest`, `customer`, `staff`, `manager`, `admin`). Các tài khoản demo dưới đây được nạp tự động qua `npm run db:seed -w @ctbs/api` (mật khẩu đọc từ biến `SEED_DEMO_PASSWORD` trong `.env`, mẫu dev: `DemoCinema@2026!`):

| Vai trò    | Mô tả                                                                | Tài khoản demo                                                   |
| ---------- | -------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `guest`    | Khách vãng lai (đặt vé không cần tài khoản, tra cứu theo mã đặt chỗ) | Không cần đăng nhập                                              |
| `customer` | Khách hàng đã đăng ký & xác thực email                               | `customer@cinema.local`                                          |
| `staff`    | Nhân viên rạp (soát vé thuộc cụm rạp được gán)                       | `staff.hcm@cinema.local` (HCM), `staff.hn@cinema.local` (HN)     |
| `manager`  | Quản lý cụm rạp (vận hành suất chiếu & báo cáo cụm rạp)              | `manager.hcm@cinema.local` (HCM), `manager.hn@cinema.local` (HN) |
| `admin`    | Quản trị viên toàn hệ thống                                          | `admin@cinema.local`                                             |

## Quy trình Git & Pull Request

Xem chi tiết tại [CONTRIBUTING.md](./CONTRIBUTING.md) và các ràng buộc kỹ thuật bắt buộc tại [AGENT.md](./AGENT.md).
