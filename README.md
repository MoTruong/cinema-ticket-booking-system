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
npm install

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

## Biến môi trường

- Tuyệt đối **không** commit tệp `.env` hoặc bất kỳ chuỗi bí mật nào (mật khẩu CSDL, JWT secret, API key, SMTP...).
- Không đặt bí mật trong biến `VITE_*` vì sẽ bị đóng gói vào bundle phía client.
- Danh sách đầy đủ biến môi trường mẫu sẽ được cung cấp tại `.env.example` (thiết lập cùng Docker Compose ở task tiếp theo).

## Tài khoản demo theo vai trò

Hệ thống hỗ trợ 5 vai trò bắt buộc (`guest`, `customer`, `staff`, `manager`, `admin`). Thông tin đăng nhập demo sẽ được cập nhật đồng bộ cùng script seed Knex 3:

| Vai trò    | Mô tả                                                                | Tài khoản demo               |
| ---------- | -------------------------------------------------------------------- | ---------------------------- |
| `guest`    | Khách vãng lai (đặt vé không cần tài khoản, tra cứu theo mã đặt chỗ) | Không cần đăng nhập          |
| `customer` | Khách hàng đã đăng ký & xác thực email                               | _Sẽ cập nhật cùng Knex seed_ |
| `staff`    | Nhân viên rạp (soát vé thuộc cụm rạp được gán)                       | _Sẽ cập nhật cùng Knex seed_ |
| `manager`  | Quản lý cụm rạp (vận hành suất chiếu & báo cáo cụm rạp)              | _Sẽ cập nhật cùng Knex seed_ |
| `admin`    | Quản trị viên toàn hệ thống                                          | _Sẽ cập nhật cùng Knex seed_ |

## Quy trình Git & Pull Request

Xem chi tiết tại [CONTRIBUTING.md](./CONTRIBUTING.md) và các ràng buộc kỹ thuật bắt buộc tại [AGENT.md](./AGENT.md).

## Chạy môi trường phát triển bằng Docker Compose

### Yêu cầu

- Docker Engine hoặc Docker Desktop có hỗ trợ Docker Compose.
- Các cổng `3000`, `3001`, `3002`, `5432` và `8025` chưa được tiến trình khác sử dụng.

### Cấu hình

Tạo tệp `.env` từ tệp mẫu:

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

```bash
# Linux/macOS
cp .env.example .env
```

Thay toàn bộ giá trị `replace-with-...` trong `.env` bằng giá trị chỉ dùng cho máy
phát triển. Các mật khẩu trong `*_DATABASE_URL` phải khớp với biến
`*_DB_PASSWORD` tương ứng. Không commit `.env` hoặc dùng secret thật trong
`.env.example`; biến `VITE_*` không được chứa bí mật.

### Khởi động và kiểm tra

```bash
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

| Service       | Địa chỉ trên máy host          | Phụ thuộc                          |
| ------------- | ------------------------------ | ---------------------------------- |
| PostgreSQL 17 | `localhost:5432`               | volume `postgres_data`             |
| Mailpit       | `http://localhost:8025`        | SMTP nội bộ `mailpit:1025`         |
| Core API      | `http://localhost:3000/health` | database `ctbs_api`                |
| Payment       | `http://localhost:3001/health` | database `ctbs_payment`            |
| Notification  | `http://localhost:3002/health` | database `ctbs_notification`, SMTP |

Kiểm tra health endpoint bằng PowerShell:

```powershell
Invoke-RestMethod http://localhost:3000/health
Invoke-RestMethod http://localhost:3001/health
Invoke-RestMethod http://localhost:3002/health
```

Hoặc bằng Linux/macOS:

```bash
curl --fail http://localhost:3000/health
curl --fail http://localhost:3001/health
curl --fail http://localhost:3002/health
```

Xem log và dừng hệ thống:

```bash
docker compose logs -f api
docker compose logs -f payment
docker compose logs -f notification
docker compose stop
```

`docker compose stop` giữ nguyên volume PostgreSQL. Chỉ dùng `docker compose down`
khi muốn xóa container và network; không thêm `-v` nếu cần giữ dữ liệu.

### Giao tiếp nội bộ và xử lý lỗi

Các container giao tiếp trên network `cinema-network` bằng tên service, không dùng
`localhost`: `postgres:5432`, `mailpit:1025`, `api:3000`, `payment:3001` và
`notification:3002`. Ba tài khoản database riêng được tạo khi volume PostgreSQL
được khởi tạo lần đầu, giúp mỗi service chỉ sở hữu database của mình.

- Nếu Compose báo thiếu biến, kiểm tra `.env` đã được tạo và không còn giá trị rỗng.
- Nếu database từ chối đăng nhập sau khi đổi mật khẩu, volume có thể đã được khởi
  tạo bằng cấu hình cũ. Không xóa volume khi chưa sao lưu hoặc xác nhận dữ liệu có
  thể bỏ.
- Nếu cổng bị chiếm, đổi cổng host tương ứng trong `.env` rồi chạy lại Compose.
- Nếu service không healthy, dùng `docker compose ps` và
  `docker compose logs <service>` để xem lỗi cấu hình hoặc kết nối.
