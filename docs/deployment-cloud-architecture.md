# Quyết định Kiến trúc Cloud & Cấu hình Branch Protection (`S2-01`)

Tài liệu này chốt lựa chọn nền tảng triển khai Cloud cho **Cinema Ticket Booking System** phục vụ giai đoạn deploy ở Sprint 3 (đóng tồn đọng Task #5 từ Sprint 1) và ghi nhận cấu hình **Branch Protection** cho nhánh `main`, tuân thủ [AGENT.md](../AGENT.md) và [CONTRIBUTING.md](../CONTRIBUTING.md).

---

## 1. Quyết định chốt nền tảng Cloud (ADR)

- **Front-end SPA (`apps/web` — React 19 + Vite):** **Vercel**
  - Build tĩnh từ Vite, tự động tạo Preview Deployment cho mỗi Pull Request, hỗ trợ rewrite fallback cho React Router Data Router.
  - Chỉ cấu hình biến môi trường công khai `VITE_API_BASE_URL` (tuyệt đối không đưa bí mật vào `VITE_*`).
- **Back-end SOA (`services/api`, `services/payment`, `services/notification`) & Cơ sở dữ liệu (PostgreSQL 17):** **Render**
  - Triển khai 3 dịch vụ Node.js 22 / Express 5 trực tiếp từ `Dockerfile` của từng dịch vụ (`services/*/Dockerfile`) trên Render Web Services / Private Services.
  - Dùng **Render Managed PostgreSQL 17** để lưu trữ cô lập 3 database theo kiến trúc SOA.

---

## 2. So sánh Render vs DigitalOcean & Lý do lựa chọn Render

| Tiêu chí | Render (Đã chốt) | DigitalOcean (Droplet / App Platform) |
| --- | --- | --- |
| **Triển khai Docker** | Hỗ trợ trực tiếp `Dockerfile` cho từng service trong monorepo, auto-deploy khi merge `main`. | Droplet phải tự cấu hình Docker Compose, Nginx reverse proxy, Certbot/TLS và systemd; App Platform đắt hơn cho multi-service. |
| **PostgreSQL 17 Managed** | Có sẵn Managed PostgreSQL 17, hỗ trợ SSL, sao lưu và tạo nhiều database cô lập (`cinema_api`, `cinema_payment`, `cinema_notification`). | Cần thêm Managed Database riêng (chi phí tối thiểu cao hơn) hoặc tự vận hành PostgreSQL trong container trên Droplet. |
| **HTTPS / TLS & Proxy** | Tự động cấp TLS/HTTPS cho mọi public service (`ctbs-api`, `ctbs-payment`), tương thích `TRUST_PROXY=1`. | Trên Droplet phải tự cấu hình Nginx + Let's Encrypt và gia hạn chứng chỉ định kỳ. |
| **Mạng nội bộ S2S** | Hỗ trợ Internal Host/Private Network cho giao tiếp nội bộ giữa `api`, `payment` và `notification`. | Cần cấu hình VPC / private firewall thủ công nếu dùng Droplet. |
| **Chi phí & Vận hành đồ án** | Phù hợp ngân sách sinh viên/demo, giảm tối đa công sức vận hành hạ tầng (Ops) để tập trung vào nghiệp vụ, bảo mật và kiểm thử. | Phù hợp hơn khi cần toàn quyền quản trị máy chủ Linux, nhưng tăng rủi ro cấu hình sai bảo mật hạ tầng. |

**Kết luận:** Chọn **Vercel (SPA) + Render (3 Express services + PostgreSQL 17)** đáp ứng đầy đủ ràng buộc trong [AGENT.md](../AGENT.md) (đóng gói Docker, cô lập dữ liệu dịch vụ, có URL công khai cho SPA và Swagger UI `/docs`).

---

## 3. Kiến trúc triển khai dự kiến cho Sprint 3 (Render + Vercel)

| Thành phần | Nền tảng & Loại dịch vụ | Nguồn build / Vai trò | Đường dẫn & Health Check |
| --- | --- | --- | --- |
| `ctbs-web` | Vercel (Static SPA) | `apps/web` (Vite build `dist/`) | URL công khai HTTPS của SPA |
| `ctbs-api` | Render Web Service (Docker) | `services/api/Dockerfile` — Core API (`/api/v1/*`, `/docs`, `/share/*`) | `GET /health` |
| `ctbs-payment` | Render Web Service (Docker) | `services/payment/Dockerfile` — Thanh toán giả lập (`X-API-Key` timing-safe) & webhook HMAC | `GET /health` |
| `ctbs-notification` | Render Private/Web Service (Docker) | `services/notification/Dockerfile` — Email & vé QR (Ed25519 JWT `aud`, `scope`, `exp <= 60s`) | `GET /health` |
| `ctbs-postgres` | Render Managed PostgreSQL 17 | 3 DB cô lập (`cinema_api`, `cinema_payment`, `cinema_notification`), role riêng từng service, bật `btree_gist` & `pg_trgm` trên `cinema_api` | Kết nối TLS (`DB_SSL=true`) |
| Email demo sandbox | Mailpit / SMTP sandbox | Dùng cho môi trường demo (tuyệt đối không commit hay dùng thông tin email cá nhân thật) | `SMTP_HOST`, `SMTP_PORT` |

### Lưu ý cấu hình môi trường & bảo mật trên Render

1. **Reverse Proxy & Cookies:** Đặt `NODE_ENV=production`, `TRUST_PROXY=1` để `express-rate-limit` và `req.protocol` nhận diện đúng IP/HTTPS phía sau proxy của Render; bật `AUTH_COOKIE_SECURE=true` và `DB_SSL=true`.
2. **CORS Allowlist:** Đặt `CORS_ORIGIN=https://<ten-mien-vercel>` (hỗ trợ danh sách phân tách bằng dấu phẩy; tuyệt đối không dùng `*` khi bật `credentials`).
3. **Port dịch vụ trên Render:** Render cấp biến `PORT` mặc định cho Web Service (thường `10000`), trong khi các service đọc `API_PORT`, `PAYMENT_PORT` hoặc `NOTIFICATION_PORT`. Khi deploy Sprint 3, cấu hình khớp biến cổng của từng service trên Render (hoặc ánh xạ `PORT` trong cấu hình deploy của Sprint 3).
4. **Cô lập bí mật theo môi trường:** Tạo bộ bí mật riêng cho Production trong Render Environment Variables / Secret Groups (tuyệt đối không tái sử dụng secret từ `.env` local):
   - `JWT_SECRET` (≥ 32 byte ngẫu nhiên)
   - `INTERNAL_API_KEY` (≥ 16 ký tự ngẫu nhiên)
   - `PAYMENT_WEBHOOK_SECRET` (độc lập với `INTERNAL_API_KEY`, ≥ 32 ký tự)
   - Cặp khóa `SERVICE_TOKEN_PRIVATE_KEY` / `SERVICE_TOKEN_PUBLIC_KEY` (Ed25519)
5. **Health check:** Cấu hình đường dẫn kiểm tra sức khỏe `/health` trên cả 3 dịch vụ Render (`200` khi DB sẵn sàng, `503` khi mất kết nối DB).

---

## 4. Ghi nhận cấu hình GitHub Branch Protection trên nhánh `main` (Task #5 từ Sprint 1)

Nhánh `main` của repository `MoTruong/cinema-ticket-booking-system` áp dụng quy tắc bảo vệ (Branch Protection / Ruleset) nhằm đảm bảo mọi thay đổi đều qua review chéo và vượt qua toàn bộ pipeline CI tại [`.github/workflows/ci.yml`](../.github/workflows/ci.yml):

- **Require a pull request before merging:**
  - Cấm push trực tiếp lên `main` dưới mọi hình thức.
  - Yêu cầu tối thiểu **1 approving review** từ thành viên trong cặp review chéo (theo [CONTRIBUTING.md](../CONTRIBUTING.md): TV1 ↔ TV4/TV5; TV2 ↔ TV3).
  - Bật **Dismiss stale pull request approvals when new commits are pushed**.
- **Require status checks to pass before merging:**
  - Yêu cầu nhánh PR đồng bộ trước khi merge và bắt buộc toàn bộ **7 job** trong workflow `Pull Request CI` đều xanh:
    1. `Format check` (`npm run format:check`)
    2. `Typecheck` (`npm run typecheck`)
    3. `ESLint` (`npm run lint`)
    4. `Build` (`npm run build`)
    5. `Vitest` (`npm test` — bao gồm coverage `services/api/src` ≥ 60%)
    6. `OpenAPI lint` (`npm run generate:openapi && git diff --exit-code packages/shared/openapi.json services/api/openapi.yaml && npm run lint:openapi`)
    7. `Security audit` (`npm audit --audit-level=high --include=dev`)
- **Bảo vệ lịch sử nhánh `main`:**
  - Chặn **force push** (`Allow force pushes: disabled`).
  - Chặn **xóa nhánh** (`Allow deletions: disabled`).

---

## 5. Kiến trúc & Runbook Triển khai Cloud Preview (`chore/cloud-preview`)

### 5.1. Sơ đồ kiến trúc Cloud Preview

```mermaid
flowchart LR
  User["Trình duyệt người dùng (HTTPS)"] -->|SPA Static + F5 rewrite| Vercel["ctbs-web (Vercel Static SPA)"]
  User -->|REST API + Cookie + Swagger /docs| API["ctbs-api (Render Web Service)"]
  User -->|Mock Checkout POST| Payment["ctbs-payment (Render Web Service)"]

  API -->|S2S X-API-Key| Payment
  Payment -->|Webhook HMAC-SHA256 + Timestamp| API
  API -->|S2S Ed25519 JWT| Notification["ctbs-notification (Render Private/Web Service)"]
  Notification -->|TLS SMTP| SMTP["SMTP Sandbox (Mailtrap / Brevo / Resend)"]

  API -->|DB_SSL=true| PG_API[("Render PostgreSQL 17: cinema_api")]
  Payment -->|DB_SSL=true| PG_PAY[("Render PostgreSQL 17: cinema_payment")]
  Notification -->|DB_SSL=true| PG_NOTIF[("Render PostgreSQL 17: cinema_notification")]
```

### 5.2. Danh sách Service, URL & Cổng

| Service | Nền tảng | Public URL (HTTPS) | Internal URL (S2S) | Cổng runtime | Health check |
| --- | --- | --- | --- | --- | --- |
| `ctbs-web` | Vercel (Static SPA + Same-Site Proxy) | `https://cinema-ticket-booking-system-woad.vercel.app` | — | Managed HTTPS (443) | `/` (`HTTP 200`) |
| `ctbs-api` | Render Web Service (Docker, `singapore`) | `https://ctbs-api-wqis.onrender.com` (Swagger `/docs/`) | `http://<api-internal-host>:<PORT>` | `API_PORT` hoặc `PORT` (Render mặc định `10000`) | `GET /health` (`HTTP 200`) |
| `ctbs-payment` | Render Web Service (Docker, `singapore`) | `https://ctbs-payment-wqis.onrender.com` | `http://<payment-internal-host>:<PORT>` | `PAYMENT_PORT` hoặc `PORT` (Render mặc định `10000`) | `GET /health` (`HTTP 200`) |
| `ctbs-notification` | Render Web Service (Docker, `singapore`, `plan: free`) | `https://ctbs-notification-wqis.onrender.com` (chỉ nhận Ed25519 JWT) | `http://<notif-internal-host>:<PORT>` | `NOTIFICATION_PORT` hoặc `PORT` (Render mặc định `10000`) | `GET /health` (`HTTP 200`) |
| `ctbs-postgres` | Render Managed PostgreSQL 17 (`singapore`) | Không công khai | `dpg-dcgmido473hc73aspjh0-a` (`5432`) | `5432` (TLS `DB_SSL=true`) | `pg_isready` / `/health` |

> **Lưu ý về cổng & Render Free Tier:**
> - Cả 3 service backend (`api`, `payment`, `notification`) đã hỗ trợ fallback đọc biến `PORT` do Render tự inject nếu không đặt `API_PORT` / `PAYMENT_PORT` / `NOTIFICATION_PORT`.
> - Blueprint [render.yaml](../render.yaml) khai báo sẵn 3 Docker Web Service ở region `singapore` (khớp `ctbs-postgres`) và **không** tạo lại block `databases:` để tránh xung đột với DB free-tier hiện có.
> - Trên Render Free Tier, service có thể "ngủ" sau ~15 phút không có traffic; cần cấu hình timeout S2S rộng hơn local (`PAYMENT_HTTP_TIMEOUT_MS=25000`, `NOTIFICATION_TIMEOUT_MS=25000`, `PAYMENT_WEBHOOK_TIMEOUT_MS=15000`).

### 5.3. Danh sách biến môi trường Cloud Preview (không chứa secret)

Chạy `node scripts/generate-cloud-secrets.mjs` ở máy local để sinh bộ secret ngẫu nhiên mới (tuyệt đối không tái sử dụng `.env` local và không commit output).

| Biến môi trường | Áp dụng cho | Công dụng | Giá trị khuyến nghị trên Cloud Preview |
| --- | --- | --- | --- |
| `NODE_ENV` | `api`, `payment`, `notification` | Chế độ runtime | `production` |
| `LOG_LEVEL` | `api`, `payment`, `notification` | Mức log Pino | `info` |
| `TZ` | Tất cả backend | Múi giờ chuẩn nghiệp vụ | `Asia/Ho_Chi_Minh` |
| `VITE_API_BASE_URL` | `ctbs-web` (build-time) | Base URL API cho SPA | `/api/v1` (**Option A Same-Site Proxy — khuyến nghị**) hoặc `https://<api-domain>/api/v1` (Option B Cross-Site) |
| `CORS_ORIGIN` | `api` | Allowlist origin hợp lệ (không dùng `*`) | `https://<vercel-domain>` |
| `API_PUBLIC_URL` | `api` | Canonical URL cho `/share/*` og:url | `https://<vercel-domain>` (Option A) hoặc `https://<api-domain>` (Option B) |
| `TRUST_PROXY` | `api`, `payment` | Tin cậy `X-Forwarded-*` sau proxy Render (bắt buộc cho `express-rate-limit` và `req.protocol`) | `1` |
| `AUTH_COOKIE_NAME` | `api` | Tên cookie refresh token | `ctbs_refresh_token` |
| `AUTH_COOKIE_PATH` | `api` | Path giới hạn của refresh cookie | `/api/v1/auth` |
| `AUTH_COOKIE_SECURE` | `api` | Bắt buộc HTTPS cho cookie | `true` |
| `AUTH_COOKIE_SAME_SITE` | `api` | Chính sách SameSite (`strict` \| `lax` \| `none`) | `strict` (**Option A Same-Site Proxy — khuyến nghị**, tuân thủ [AGENT.md](../AGENT.md) §5.2); chỉ dùng `none` (+ `AUTH_COOKIE_SECURE=true`) cho Option B |
| `JWT_SECRET` | `api` | Khóa ký access JWT HS256 (≥ 32 bytes) | Sinh từ `scripts/generate-cloud-secrets.mjs` |
| `JWT_ISSUER` / `JWT_AUDIENCE` | `api` | Claims xác thực JWT | `cinema-ticket-booking-system` / `cinema-ticket-booking-web` |
| `BOOKING_GUEST_MANAGE_TOKEN_SECRET` | `api` | Khóa ký token quản lý vé khách (≥ 32 bytes, độc lập) | Sinh từ `scripts/generate-cloud-secrets.mjs` |
| `INTERNAL_API_KEY` | `api`, `payment` | Shared secret cho S2S `X-API-Key` | Sinh từ `scripts/generate-cloud-secrets.mjs` |
| `PAYMENT_SERVICE_URL` | `api` | URL gọi `ctbs-payment` (`X-API-Key`) | `https://<payment-domain>` (hoặc internal URL nếu cùng network) |
| `PAYMENT_PUBLIC_URL` | `api` | URL công khai trả về trình duyệt để checkout | `https://<payment-domain>` |
| `PAYMENT_HTTP_TIMEOUT_MS` | `api` | Timeout gọi `ctbs-payment` (tránh fail do cold start) | `25000` |
| `PAYMENT_CHECKOUT_TOKEN_SECRET` | `payment` | Khóa ký token phiên thanh toán (≥ 32 ký tự, độc lập) | Sinh từ `scripts/generate-cloud-secrets.mjs` |
| `PAYMENT_WEBHOOK_SECRET` | `api`, `payment` | Khóa ký HMAC-SHA256 webhook (≥ 32 ký tự, độc lập) | Sinh từ `scripts/generate-cloud-secrets.mjs` |
| `PAYMENT_WEBHOOK_TIMEOUT_MS` | `payment` | Timeout gửi webhook về `ctbs-api` | `15000` |
| `PAYMENT_CHECKOUT_ORIGINS` | `payment` | Allowlist CORS cho trang/API checkout giả lập | `https://<vercel-domain>` |
| `API_SERVICE_URL` | `payment` | URL `ctbs-api` để gửi webhook callback | `https://<api-domain>` (hoặc internal URL) |
| `NOTIFICATION_SERVICE_URL` | `api` | URL gọi `ctbs-notification` | `https://<notif-domain>` (hoặc internal URL) |
| `NOTIFICATION_TIMEOUT_MS` | `api` | Timeout gọi `ctbs-notification` | `25000` |
| `SERVICE_TOKEN_PRIVATE_KEY` | `api` | Private key Ed25519 ký S2S JWT | Sinh từ `scripts/generate-cloud-secrets.mjs` |
| `SERVICE_TOKEN_PUBLIC_KEY` | `notification` | Public key Ed25519 xác thực S2S JWT | Sinh từ `scripts/generate-cloud-secrets.mjs` |
| `EMAIL_TRANSPORT` | `notification` | Chế độ gửi mail (`smtp` \| `mailtrap_sandbox`) | `mailtrap_sandbox` (bắt buộc trên **Render Free Tier** vì Render chặn cổng SMTP outbound `25`/`465`/`587`; local Docker vẫn dùng `smtp` + Mailpit) |
| `MAILTRAP_INBOX_ID`, `MAILTRAP_API_TOKEN`, `MAILTRAP_API_BASE_URL` | `notification` | Thông số HTTPS Mailtrap Email Testing Sandbox API (cổng `443`) | Lấy từ Mailtrap → Email Testing → Inboxes (`MAILTRAP_API_BASE_URL` mặc định `https://sandbox.api.mailtrap.io`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | `notification` | Cấu hình SMTP (chỉ cần `SMTP_FROM` khi dùng `mailtrap_sandbox`) | `SMTP_FROM=no-reply@aura-cinema.demo`; các biến host/port/auth dùng cho SMTP local hoặc Paid plan |
| `SMTP_TIMEOUT_MS` | `notification` | Timeout kết nối/TLS SMTP cloud (ms) | `10000` |
| `SMTP_HEALTH_CACHE_MS` | `notification` | Thời gian cache kết quả `mailer.verify()` thành công trên `/health` (tránh rate-limit SMTP) | `60000` (mặc định khi `NODE_ENV=production`) |
| `DB_SSL` | `api`, `payment`, `notification` | Bắt buộc TLS khi kết nối Postgres cloud | `true` |
| `API_DATABASE_URL`, `PAYMENT_DATABASE_URL`, `NOTIFICATION_DATABASE_URL` | Tương ứng từng service | Chuỗi kết nối Postgres cô lập từng service | Render Managed Postgres URL (`?sslmode=require` hoặc `DB_SSL=true`) |
| `SEED_DEMO_PASSWORD` | `api` (lúc seed) | Mật khẩu tài khoản demo khi chạy seed | Sinh từ `scripts/generate-cloud-secrets.mjs` |

### 5.4. Hướng dẫn triển khai từng thành phần

1. **PostgreSQL 17 (Render Managed PostgreSQL)**:
   - Tạo instance PostgreSQL 17 và 3 database riêng (`cinema_api`, `cinema_payment`, `cinema_notification`) với role riêng theo [infra/postgres/init-databases.sql](../infra/postgres/init-databases.sql).
   - Bật extension `btree_gist` và `pg_trgm` trên `cinema_api`.
2. **Backend Services (Render — Docker / Blueprint)**:
   - Dùng Blueprint [render.yaml](../render.yaml) (hoặc tạo thủ công 3 Docker Web Service ở region `singapore` từ root repo với `services/api/Dockerfile`, `services/payment/Dockerfile`, `services/notification/Dockerfile`).
   - Cấu hình Health Check Path: `/health`.
   - Chạy `node scripts/generate-cloud-secrets.mjs` để tạo bộ secret mới và nhập toàn bộ biến môi trường theo bảng 5.3 (không dùng lại secret local).
3. **Migrate & Seed Database Demo**:
   - Chạy migration cho từng service (qua Render Shell hoặc từ local với `DB_SSL=true`):
     ```bash
     npm run db:migrate --workspace @ctbs/api -- --env production
     npm run db:migrate --workspace @ctbs/payment -- --env production
     npm run db:migrate --workspace @ctbs/notification -- --env production
     ```
   - Chạy seed dữ liệu demo một lần cho môi trường preview (chỉ chạy trên DB demo, tuyệt đối không chạy trên production thật):
     ```bash
     SEED_DEMO_PASSWORD='<demo-password>' npm run db:seed --workspace @ctbs/api -- --env production
     npm run db:seed --workspace @ctbs/payment -- --env production
     npm run db:seed --workspace @ctbs/notification -- --env production
     ```
4. **Frontend SPA (Vercel)**:
   - Import repo từ root (`vercel.json` đã cấu hình `buildCommand`, `outputDirectory: apps/web/dist`, security headers và rewrite `/(.*) -> /index.html`).
   - **Khuyến nghị Option A (Same-Site Proxy):** Trước khi build, thêm rewrite `/api/:path*` → `https://<api-domain>/api/:path*` và `/share/:path*` → `https://<api-domain>/share/:path*` (đặt **trước** rule `/(.*) -> /index.html`) trong [vercel.json](../vercel.json), rồi đặt `VITE_API_BASE_URL=/api/v1` trên Vercel và `AUTH_COOKIE_SAME_SITE=strict` trên Render.
   - **Dự phòng Option B (Cross-Site trực tiếp):** Giữ nguyên `vercel.json`, đặt `VITE_API_BASE_URL=https://<api-domain>/api/v1` trên Vercel và `AUTH_COOKIE_SAME_SITE=none` (+ `AUTH_COOKIE_SECURE=true`) trên Render.

### 5.5. Luồng HTTPS, Cookie, CORS, Auth, Payment & Notification

- **HTTPS & Cookie (`Option A` vs `Option B`)**:
  - `TRUST_PROXY=1` trên cả `ctbs-api` và `ctbs-payment` giúp Express nhận diện đúng `req.protocol === 'https'` và IP client thực phía sau proxy Render (bắt buộc cho `express-rate-limit` v8).
  - **Option A — Same-Site Vercel Proxy (Khuyến nghị):** Trình duyệt chỉ gọi `https://<vercel-domain>/api/v1/*` cùng origin nên cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth` hoạt động ổn định cả trong **Chrome Incognito** lẫn **Safari ITP**, đáp ứng đúng [AGENT.md](../AGENT.md) §5.2.
  - **Option B — Direct Cross-Site (Fallback):** Vì `*.vercel.app` và `*.onrender.com` khác eTLD+1, bắt buộc đặt `AUTH_COOKIE_SAME_SITE=none` kết hợp `AUTH_COOKIE_SECURE=true` và `httpOnly: true`; lưu ý trình duyệt ẩn danh/Safari chặn third-party cookie có thể làm mất phiên khi nhấn **F5**. Trong cả hai phương án, `verifyCookieOrigin` vẫn kiểm tra header `Origin` đối chiếu `CORS_ORIGIN` để chống CSRF.
- **CORS**: `CORS_ORIGIN` (API) và `PAYMENT_CHECKOUT_ORIGINS` (Payment) chỉ liệt kê origin HTTPS chính xác của Web SPA, không dùng `*`.
- **Auth & Notification**: Khi đăng ký, `ctbs-api` dùng `CORS_ORIGIN[0]` làm `spaBaseUrl` để tạo liên kết `/verify-email?token=...` trỏ đúng domain Vercel và gửi qua `ctbs-notification` (S2S Ed25519 JWT). Do **Render Free Web Services chặn outbound SMTP `25`/`465`/`587`**, bản Cloud Preview Free dùng `EMAIL_TRANSPORT=mailtrap_sandbox` qua HTTPS cổng `443`; môi trường local Docker vẫn dùng `EMAIL_TRANSPORT=smtp` với Mailpit.
- **Payment & Webhook**: `ctbs-api` gọi `ctbs-payment` qua `PAYMENT_SERVICE_URL` (`X-API-Key`), trả `paymentUrl` dựa trên `PAYMENT_PUBLIC_URL` cho trình duyệt checkout giả lập, sau đó `ctbs-payment` gửi webhook có chữ ký HMAC-SHA256 + timestamp + chống replay về `API_SERVICE_URL/api/v1/internal/webhooks/payment`.

### 5.6. Smoke Test Checklist & Trạng thái hiện tại

Xác minh trực tiếp trên môi trường cloud thật ngày **25/12/2026** (nhánh `chore/cloud-preview`, **Option A — Same-Site Vercel Proxy**, `AUTH_COOKIE_SAME_SITE=strict`):

- [x] Truy cập Web SPA bằng HTTPS (`https://cinema-ticket-booking-system-woad.vercel.app`) — `HTTP 200`, tải đầy đủ phim/poster từ Render PostgreSQL 17, 0 lỗi console.
- [x] Truy cập Swagger UI (`https://ctbs-api-wqis.onrender.com/docs/`) — `HTTP 200`, hiển thị `Cinema Ticket Booking System — Core API 0.1.0 OAS 3.1`.
- [x] Đăng ký tài khoản mới (`POST /api/v1/auth/register` → `HTTP 201`), nhận email xác thực qua **Mailtrap Sandbox HTTPS API** (cổng `443`, Inbox `5117096`, link trỏ đúng `https://cinema-ticket-booking-system-woad.vercel.app/verify-email?token=...`) và kích hoạt thành công (`POST /api/v1/auth/verify-email` → `HTTP 200`).
- [x] Đăng nhập thành công (`POST /api/v1/auth/login` → `HTTP 200`), nhấn **F5** trên `/account/bookings` và xác minh phiên đăng nhập vẫn giữ (`POST /api/v1/auth/refresh` trả `HTTP 200`, `cache-control: no-store`, cookie cùng site `SameSite=Strict`).
- [x] Truy cập trực tiếp và F5 các route SPA (`/movies`, `/account/bookings`) đều trả `HTTP 200`, không bị lỗi 404.
- [x] Đặt vé (suất `26/12/2026 10:00`, `AURA Làng Đại Học · Phòng IMAX`, ghế `A1`), `POST /api/v1/bookings` → `201`, thanh toán giả lập trên `https://ctbs-payment-wqis.onrender.com/payments/sessions/.../checkout` (`OPTIONS 204` + `POST 200`, `status: "SUCCESS"`, `webhookDelivered: true`, `access-control-allow-origin: https://cinema-ticket-booking-system-woad.vercel.app`), trang kết quả hiển thị **`Thanh toán thành công`** (không hiện `localhost:8025` / Mailpit), `/account/bookings` hiện đơn **`Đã xác nhận`**, và email vé điện tử kèm ảnh QR PNG `140×140` đã tới **Mailtrap Sandbox**.
- [x] Kiểm tra console/network: **0 lỗi console, 0 lỗi CORS, 0 cảnh báo cookie, 0 mixed content**; cả 3 endpoint `/health` (`ctbs-api-wqis`, `ctbs-payment-wqis`, `ctbs-notification-wqis`) đều trả `HTTP 200`.

> **Trạng thái kiểm thử Cloud thực tế (`S3-10`):** **PASS (7/7)**.
> - **Sự cố thực tế phát hiện & đã xử lý:** `ctbs-notification-wqis` ban đầu crash khi khởi động do **Render Free Web Services chặn outbound SMTP `25`/`465`/`587`**. Đã bổ sung chế độ `EMAIL_TRANSPORT=mailtrap_sandbox` (HTTPS cổng `443`) trong `services/notification` (commit `30456f0`) — giữ nguyên `EMAIL_TRANSPORT=smtp` cho Docker Compose/Mailpit local.
> - **Ghi chú chuyển tiếp cho `S3-15`:** Trong email vé điện tử, trường giờ chiếu đang hiển thị chuỗi ISO UTC (`2026-12-26T03:00:00.000Z`) thay vì giờ Việt Nam (`26/12/2026 10:00`) — đúng phạm vi task `S3-15`.
> - **Ghi chú dữ liệu demo:** Các suất `on_sale` seed trước ngày `21/12/2026` đã hết hạn nên đã chuyển 1 suất tương lai có sẵn (`26/12/2026 10:00` IMAX) từ `draft` → `on_sale` để kiểm thử thanh toán.
> - **Sau khi merge PR #54:** Chuyển **Production Branch** trên Vercel về lại `main`.

### 5.7. Hướng dẫn Rollback & Khôi phục sự cố khi triển khai thất bại

1. **Vercel (`ctbs-web`)**: Vào Vercel Dashboard → **Deployments** → chọn bản deployment ổn định gần nhất → **Instant Rollback**.
2. **Render (`ctbs-api`, `ctbs-payment`, `ctbs-notification`)**: Vào Render Dashboard → **Events / Deploys** → chọn deploy thành công trước đó → **Rollback to this deploy**.
3. **Database**: Nếu migration gây lỗi, chạy rollback Knex trên DB preview (`npm run db:rollback --workspace @ctbs/<service> -- --env production`) hoặc khôi phục từ **Render PostgreSQL Backups / Point-in-Time Recovery** (theo gói dịch vụ).

| Sự cố thường gặp | Hướng xử lý nhanh |
| --- | --- |
| **Frontend deploy thất bại** | Kiểm tra log workflow `Deploy Web to Vercel` (GitHub Actions); xác minh đủ `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`; rollback bằng Vercel **Instant Rollback**. |
| **Backend không healthy** | Kiểm tra Render Logs; xác minh `/health`, `PORT` fallback binding và đủ biến môi trường bắt buộc (fail-fast khi thiếu env). |
| **Lỗi kết nối Database** | Kiểm tra `DB_SSL=true`, connection string `*_DATABASE_URL` và trạng thái Render Managed PostgreSQL. |
| **Email không gửi được trên Render** | Kiểm tra `EMAIL_TRANSPORT=mailtrap_sandbox`, `MAILTRAP_INBOX_ID`, `MAILTRAP_API_TOKEN` (HTTPS `443`); không dùng `mailpit` hay cổng SMTP `25`/`465`/`587` trên Render Free. |

---

## 6. Triển khai tự động Frontend SPA lên Vercel qua GitHub Actions (External CI/CD)

### 6.1. Lý do tắt Git auto-deploy mặc định trên Vercel

- Trong [`vercel.json`](../vercel.json), khóa `"git": { "deploymentEnabled": false }` được bật để **tắt tích hợp tự động deploy trực tiếp từ Git webhook của Vercel**.
- Việc này ngăn Vercel gắn trạng thái lỗi đỏ (**`Deployment was blocked`**) lên các Pull Request của thành viên không thuộc team Vercel gói Hobby khi repository ở chế độ private.
- Toàn bộ cấu hình build monorepo (`@ctbs/shared` rồi `@ctbs/web`), thư mục xuất `apps/web/dist`, header bảo mật và rewrite proxy (`/api/*`, `/share/*` về Render, fallback `/*` về `/index.html`) được giữ nguyên trong `vercel.json`.

### 6.2. Pipeline deploy chính thức qua GitHub Actions

Workflow [`.github/workflows/deploy-vercel.yml`](../.github/workflows/deploy-vercel.yml) chạy trên `push` vào `main` và hỗ trợ kích hoạt thủ công (`workflow_dispatch`) theo quy trình External CI/CD chính thức của Vercel:

1. Kiểm tra đủ 3 biến bí mật bắt buộc trước khi build.
2. Checkout mã nguồn, cài đặt Node.js theo `.nvmrc` và `npm ci --no-audit`.
3. `vercel pull --yes --environment=production` để tải cấu hình và biến môi trường dự án từ Vercel.
4. `vercel build --prod` để build artifact tĩnh vào `.vercel/output`.
5. `vercel deploy --prebuilt --prod` để tải artifact đã build lên Vercel Production và ghi URL deployment vào GitHub Step Summary.

### 6.3. Bí mật cần cấu hình trong GitHub Actions

Vào **Repository Settings → Secrets and variables → Actions → New repository secret** và thêm:

| Tên Secret | Cách lấy giá trị |
| --- | --- |
| `VERCEL_TOKEN` | Vercel **Account Settings → Tokens → Create Token** (scope phù hợp với team `motruong's projects`). |
| `VERCEL_ORG_ID` | Chạy `npx vercel link` tại thư mục gốc repo (tài khoản chủ team), đọc trường `orgId` trong `.vercel/project.json`. |
| `VERCEL_PROJECT_ID` | Đọc trường `projectId` trong `.vercel/project.json` sau khi chạy `npx vercel link`. |

*(Thư mục `.vercel/` đã được thêm vào `.gitignore` và `.prettierignore` để không vô tình commit cấu hình local.)*

### 6.4. Lưu ý chính sách Vercel Hobby trên repository private

Với repository **private** thuộc team **Vercel Hobby**, Vercel vẫn kiểm tra quyền sở hữu team đối với author của commit được triển khai (bao gồm cả merge commit trên `main`). Để deployment `main` luôn thành công qua pipeline trên, áp dụng một trong ba phương án chính thức của Vercel:

1. Quy ước chỉ chủ team Vercel (`@MoTruong`) bấm **Merge pull request** vào `main`.
2. Chuyển repository sang chế độ **Public** (Vercel cho phép collaborator miễn phí trên repo public).
3. Nâng cấp lên **Vercel Pro** và thêm các thành viên nhóm vào team.
