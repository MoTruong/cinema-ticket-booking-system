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

- **Node.js:** `>= 22.15.0` (LTS — xem `.nvmrc` = `22.15.0`)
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
npm run generate:openapi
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
- **OpenAPI lint** tự động sinh lại `packages/shared/openapi.json` và
  `services/api/openapi.yaml` từ schema Zod 4 trong `@ctbs/shared` qua lệnh
  `npm run generate:openapi`, kiểm tra `git diff --exit-code` để đảm bảo không
  lệch hợp đồng, sau đó chạy `npm run lint:openapi` trên cả bốn đặc tả trong
  `redocly.yaml`.
- **API Integration Tests (PostgreSQL 17):** Job riêng `api-integration` khởi chạy service container `postgres:17`, tạo database kiểm thử `cinema_api_test`, chạy migration/seed và thực thi toàn bộ 9 suite Supertest DB (`services/api/tests/*.db.test.ts`), đồng thời kiểm tra không có test nào bị skip.
- **E2E Tests (Docker Compose + Playwright):** Job `e2e` sinh `.env.e2e` cô lập, xác thực cấu hình Compose, khởi động 3 init jobs + 6 services, chạy Playwright (`npm run test:e2e`), che thông tin nhạy cảm trong log và upload artifact `playwright-e2e-artifacts`.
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
- Danh sách đầy đủ biến môi trường mẫu được cung cấp tại `.env.example`.

Các thiết lập kết nối PostgreSQL dùng chung gồm `DB_SSL`, `DB_POOL_MIN`, `DB_POOL_MAX`
và `DB_STATEMENT_TIMEOUT_MS`. Mỗi service có URL riêng cho database runtime và database
test; `SEED_DEMO_PASSWORD` chỉ dùng cho dữ liệu mẫu cục bộ. Xem giá trị và mô tả đầy đủ
trong [`.env.example`](./.env.example).

## Tài khoản demo theo vai trò

Seed Knex tạo các tài khoản demo dưới đây. Mật khẩu ban đầu là giá trị `SEED_DEMO_PASSWORD` trong `.env`.

| Vai trò    | Mô tả                                                                | Tài khoản demo                                                                                                                                                      |
| ---------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `guest`    | Khách vãng lai (đặt vé không cần tài khoản, tra cứu theo mã đặt chỗ) | Không cần đăng nhập                                                                                                                                                 |
| `customer` | Khách hàng đã đăng ký & xác thực email                               | `customer@cinema.local`, `customer2@cinema.local`                                                                                                                   |
| `staff`    | Nhân viên rạp (soát vé thuộc cụm rạp được gán)                       | `staff.langdaihoc@cinema.local`, `staff.tanphu@cinema.local`, `staff.benthanh@cinema.local`, `staff.binhchanh@cinema.local`, `staff.tanbinh@cinema.local`           |
| `manager`  | Quản lý cụm rạp (vận hành suất chiếu & báo cáo cụm rạp)              | `manager.langdaihoc@cinema.local`, `manager.tanphu@cinema.local`, `manager.benthanh@cinema.local`, `manager.binhchanh@cinema.local`, `manager.tanbinh@cinema.local` |
| `admin`    | Quản trị viên toàn hệ thống                                          | `admin@cinema.local`                                                                                                                                                |

## Quy trình Git & Pull Request

Xem chi tiết tại [CONTRIBUTING.md](./CONTRIBUTING.md) và các ràng buộc kỹ thuật bắt buộc tại [AGENT.md](./AGENT.md).

## Triển khai Cloud (Đã chốt)

Nhóm chốt triển khai **Vercel** cho Front-end SPA (`apps/web`) và **Render** cho 3 dịch vụ Back-end (`services/api`, `services/payment`, `services/notification`) cùng **PostgreSQL 17** quản lý tập trung. Xem chi tiết kiến trúc, cấu hình biến môi trường, xác minh và quy trình khôi phục tại [docs/deployment-cloud-architecture.md](./docs/deployment-cloud-architecture.md).

| Thành phần                   | URL công khai                                        | Ghi chú                                                  |
| ---------------------------- | ---------------------------------------------------- | -------------------------------------------------------- |
| **Front-end SPA (Vercel)**   | https://cinema-ticket-booking-system-woad.vercel.app | React 19 SPA, rewrite `/api/*` và `/share/*` sang Render |
| **Core API (Render)**        | https://ctbs-api-wqis.onrender.com                   | Health check: `GET /health`                              |
| **Payment Service (Render)** | https://ctbs-payment-wqis.onrender.com               | Health check: `GET /health`                              |
| **Notification (Render)**    | https://ctbs-notification-wqis.onrender.com          | Health check: `GET /health`                              |
| **Swagger UI (OpenAPI 3.1)** | https://ctbs-api-wqis.onrender.com/docs/             | Tài liệu REST API tương tác                              |

> **Trạng thái kiểm tra Cloud gần nhất (27/12/2026):** Vercel SPA đang phục vụ bản build từ commit `875c4b2` (các commit mới hơn trên `main` gặp `TEAM_ACCESS_REQUIRED` trên Vercel Hobby); cả 3 dịch vụ Render đang trả `502 Bad Gateway` (`x-render-routing: no-deploy`) nên cần redeploy đồng bộ lên commit `a7aaf93`. Xem chi tiết tại [Biên bản nghiệm thu Sprint 3](./docs/release-acceptance.md).

### Nhận email thử nghiệm trên Cloud & Local

- **Local (Docker Compose):** sử dụng Mailpit tại `http://localhost:8025` (`EMAIL_TRANSPORT=smtp`, `SMTP_HOST=mailpit`, `SMTP_PORT=1025`).
- **Cloud (Render Free):** Mailpit chỉ chạy local và Render Free chặn outbound SMTP (`25`/`465`/`587`). Trên Render, cấu hình `EMAIL_TRANSPORT=mailtrap_sandbox` (HTTPS cổng `443`) cùng `MAILTRAP_INBOX_ID`, `MAILTRAP_API_TOKEN`, `MAILTRAP_API_BASE_URL` để kiểm tra email xác thực tài khoản và vé QR.

### Troubleshooting & Rollback nhanh

- **Route con trên Vercel bị 404 khi F5:** kiểm tra rule fallback `/(.*) -> /index.html` trong `vercel.json` (đặt rewrite `/api/*`, `/share/*` trước rule fallback nếu dùng Option A Same-Site Proxy).
- **Đăng nhập / API lỗi CORS hoặc cookie:** kiểm tra `CORS_ORIGIN` khớp domain Vercel, `TRUST_PROXY=1`, `AUTH_COOKIE_SECURE=true`, `AUTH_COOKIE_SAME_SITE=strict` (Option A) hoặc `none` (Option B), và `NODE_ENV=production`.
- **Rollback:** trên Vercel dùng **Deployments → Instant Rollback** (hoặc `vercel rollback`); trên Render dùng **Events / Deploys → Rollback to this deploy** và `npm run db:rollback --workspace @ctbs/<service> -- --env production` nếu cần hoàn tác migration.

## Chạy môi trường phát triển bằng Docker Compose

### Yêu cầu

- Docker Engine hoặc Docker Desktop có hỗ trợ Docker Compose.
- Các cổng `3000`, `3001`, `3002`, `5173`, `5432` và `8025` chưa được tiến trình khác sử dụng.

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

Nếu đã có `.env`, hãy cập nhật các biến mới theo `.env.example` và giữ lại các bí mật cục bộ.
Thay toàn bộ giá trị `replace-with-...` trong `.env` bằng giá trị chỉ dùng cho máy
phát triển. Các mật khẩu trong `*_DATABASE_URL` phải khớp với biến
`*_DB_PASSWORD` tương ứng. Không commit `.env` hoặc dùng secret thật trong
`.env.example`; biến `VITE_*` không được chứa bí mật.

### Khởi động và kiểm tra

```bash
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps
```

Sau khi PostgreSQL sẵn sàng, ba job `api-db-init`, `payment-db-init` và
`notification-db-init` chạy migration cho database của từng service. Backend chỉ
khởi động khi job tương ứng thoát với mã 0. Các job seed nếu
`NODE_ENV=development` và `SEED_DEMO_DATA=true`. Đặt `SEED_DEMO_PASSWORD` trong
`.env` khi bật seed demo, hoặc dùng `SEED_DEMO_DATA=false` để chỉ chạy migration.
Khi đặt `NODE_ENV=test`, job migration và backend dùng URL `*_TEST_DATABASE_URL`
của từng service.
Nếu một job thất bại, xem log bằng `docker compose logs api-db-init payment-db-init notification-db-init`.

| Service       | Địa chỉ trên máy host          | Phụ thuộc                            |
| ------------- | ------------------------------ | ------------------------------------ |
| PostgreSQL 17 | `localhost:5432`               | volume `postgres_data`               |
| Mailpit       | `http://localhost:8025`        | SMTP nội bộ `mailpit:1025`           |
| Core API      | `http://localhost:3000/health` | database `cinema_api`                |
| Payment       | `http://localhost:3001/health` | database `cinema_payment`            |
| Notification  | `http://localhost:3002/health` | database `cinema_notification`, SMTP |
| Web SPA       | `http://localhost:5173`        | Core API (`VITE_API_BASE_URL`)       |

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
được khởi tạo lần đầu. Quyền `PUBLIC` bị thu hồi trên cả database runtime, database
test và `template1`, sau đó quyền kết nối chỉ được cấp cho role sở hữu của từng service. Ba extension
`btree_gist`, `pg_trgm` và `unaccent` được bật trên `cinema_api` và `cinema_api_test`.

Compose mount `docker/postgres/init-databases.sh` để bootstrap tự động bằng biến môi trường.
Khi khởi tạo Managed PostgreSQL trên cloud bằng `infra/postgres/init-databases.sql`, truyền mật khẩu
qua biến `psql -v` (không hardcode mật khẩu trong SQL):

```bash
psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 \
  -v api_db_password="$API_DB_PASSWORD" \
  -v payment_db_password="$PAYMENT_DB_PASSWORD" \
  -v notification_db_password="$NOTIFICATION_DB_PASSWORD" \
  -f infra/postgres/init-databases.sql
```

Kiểm tra kết nối chéo và extension sau khi PostgreSQL đã healthy:

```bash
docker compose cp docker/postgres/verify-bootstrap.sh postgres:/tmp/ctbs-verify-bootstrap.sh
docker compose exec -T postgres sh /tmp/ctbs-verify-bootstrap.sh
```

- Nếu Compose báo thiếu biến, kiểm tra `.env` đã được tạo và không còn giá trị rỗng.
- Nếu database từ chối đăng nhập sau khi đổi mật khẩu, volume có thể đã được khởi
  tạo bằng cấu hình cũ. Không xóa volume khi chưa sao lưu hoặc xác nhận dữ liệu có
  thể bỏ.
- Nếu cổng bị chiếm, đổi cổng host tương ứng trong `.env` rồi chạy lại Compose.
- Nếu service không healthy, dùng `docker compose ps` và
  `docker compose logs <service>` để xem lỗi cấu hình hoặc kết nối.

### Chạy Integration Tests với PostgreSQL thật ở local

Khi PostgreSQL 17 đang chạy (ví dụ qua `docker compose up -d postgres`), trỏ biến môi trường test về `127.0.0.1:5432`:

```powershell
# PowerShell — Core API integration tests
$env:API_TEST_DATABASE_URL = "postgresql://api_user:<API_DB_PASSWORD>@127.0.0.1:5432/cinema_api_test"
npm run db:migrate --workspace @ctbs/api -- --env test
npm run db:seed --workspace @ctbs/api -- --env test
npx vitest run services/api/tests/*.db.test.ts

# PowerShell — Payment integration tests
$env:PAYMENT_TEST_DATABASE_URL = "postgresql://payment_user:<PAYMENT_DB_PASSWORD>@127.0.0.1:5432/cinema_payment_test"
npm run test:integration --workspace @ctbs/payment
```

### Truy vết `X-Request-ID` xuyên microservices trong Pino logs

Mỗi request vào `api`, `payment` hoặc `notification` đều được kiểm tra header `X-Request-Id` (`/^[a-zA-Z0-9._-]{1,128}$/`). Nếu thiếu hoặc không hợp lệ, service sinh UUID v4 mới; nếu hợp lệ, service giữ nguyên và chuyển tiếp sang các lệnh gọi S2S (`X-Request-ID` / `X-Request-Id`) và webhook. Tất cả log JSON của Pino đều gắn trường `requestId` ở top-level:

```bash
docker compose logs api payment notification | grep "<request-id>"
```

## Kiểm thử End-to-End (Docker Compose + Playwright)

Môi trường E2E chạy độc lập hoàn toàn với môi trường phát triển bằng project name riêng (`cinema-e2e`), tệp cấu hình tự sinh (`.env.e2e`) và bộ cổng riêng (`15173`, `13000`, `13001`, `13002`, `15432`, `18025`), nên **không** làm thay đổi hay xóa volume dữ liệu phát triển (`cinema-ticket-booking_postgres_data`).

### 1. Khởi động môi trường E2E

```bash
# Cài đặt trình duyệt Chromium cho Playwright (chỉ cần chạy lần đầu)
npx playwright install chromium

# Sinh tệp .env.e2e với secrets, HMAC và cặp khóa Ed25519 ngẫu nhiên
node scripts/generate-e2e-env.mjs

# Khởi động 6 service và 3 job khởi tạo trên volume mới, chờ toàn bộ healthy
docker compose -p cinema-e2e --env-file .env.e2e up --build -d --wait

# Xác nhận 3 job khởi tạo thoát với mã 0 và 6 service đều healthy
node scripts/verify-e2e-compose.mjs cinema-e2e .env.e2e
```

### 2. Chạy Playwright E2E trên local

```bash
# Chạy toàn bộ suite E2E (headless)
npm run test:e2e

# Chạy chế độ UI tương tác
npm run test:e2e:ui

# Chạy chế độ có cửa sổ trình duyệt (headed)
npm run test:e2e:headed

# Mở báo cáo Playwright HTML sau khi chạy
npm run test:e2e:report
```

### 3. Kiểm tra log khi CI thất bại

Trong GitHub Actions (`.github/workflows/ci.yml`), job `e2e` luôn (`if: ${{ always() }}`) upload artifact `playwright-e2e-artifacts`, bao gồm:

- `playwright-report/`: báo cáo HTML chi tiết từng bước.
- `test-results/junit.xml` và `test-results/e2e-metadata.txt`: kết quả JUnit XML và `commit_sha` đã kiểm thử.
- `test-results/`: screenshot, video và Playwright trace (`retain-on-failure`).
- `test-results/compose-e2e-ps.txt` và `test-results/compose-e2e.log`: trạng thái container và log toàn bộ các service/init job trong Docker Compose (đã che token, JSON key nhạy cảm, HTTP header nhạy cảm và Postgres DSN).

## Tài liệu nghiệm thu & Release (Sprint 3)

- [Biên bản nghiệm thu Sprint 3 (`docs/release-acceptance.md`)](./docs/release-acceptance.md)
- [Kết quả GitHub Actions CI (`docs/release-ci-results.md`)](./docs/release-ci-results.md)
- [Tài liệu chuẩn bị dữ liệu & kịch bản quay demo (`docs/demo-preparation.md`)](./docs/demo-preparation.md)

### 4. Dọn dẹp môi trường kiểm thử an toàn

Chỉ xóa container, network và volume của project E2E (`cinema-e2e`):

```powershell
# PowerShell
docker compose -p cinema-e2e --env-file .env.e2e down -v --remove-orphans
Remove-Item -Force .env.e2e -ErrorAction SilentlyContinue
```

```bash
# Linux/macOS
docker compose -p cinema-e2e --env-file .env.e2e down -v --remove-orphans
rm -f .env.e2e
```
