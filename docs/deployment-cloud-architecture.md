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
| `ctbs-web` | Vercel (Static SPA) | `https://<vercel-domain>` | — | Managed HTTPS (443) | `/` |
| `ctbs-api` | Render Web Service (Docker) | `https://<api-domain>` | `http://<api-internal-host>:<PORT>` | `API_PORT` hoặc `PORT` (Render mặc định `10000`) | `GET /health` |
| `ctbs-payment` | Render Web Service (Docker) | `https://<payment-domain>` | `http://<payment-internal-host>:<PORT>` | `PAYMENT_PORT` hoặc `PORT` (Render mặc định `10000`) | `GET /health` |
| `ctbs-notification` | Render Private/Web Service (Docker, `plan: free` dùng Web Service) | Không công khai API nghiệp vụ (chỉ yêu cầu Ed25519 JWT) | `http://<notif-internal-host>:<PORT>` | `NOTIFICATION_PORT` hoặc `PORT` (Render mặc định `10000`) | `GET /health` |
| `ctbs-postgres` | Render Managed PostgreSQL 17 (`singapore`) | Không công khai | Managed PostgreSQL Host (`5432`) | `5432` (TLS `DB_SSL=true`) | `pg_isready` / `/health` |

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

- [ ] Truy cập Web SPA bằng HTTPS (`https://<vercel-domain>`).
- [ ] Truy cập Swagger UI (`https://<api-domain>/docs`) và thử gọi API qua HTTPS.
- [ ] Đăng ký tài khoản mới, nhận email xác thực qua SMTP sandbox (link trỏ đúng domain Vercel) và kích hoạt thành công.
- [ ] Đăng nhập thành công, nhấn **F5** và xác minh phiên đăng nhập vẫn giữ (`POST /api/v1/auth/refresh` trả `200`).
- [ ] Truy cập trực tiếp một route SPA (ví dụ `/account/bookings`) không bị lỗi 404.
- [ ] Đặt vé, mở checkout giả lập tại `PAYMENT_PUBLIC_URL`, hoàn tất thanh toán và kiểm tra webhook cập nhật trạng thái đơn đặt vé + gửi vé điện tử.
- [ ] Kiểm tra DevTools: không có lỗi CORS, cookie, mixed content; các endpoint `/health` trả `200`.

> **Trạng thái kiểm thử Cloud thực tế:** **BLOCKED (chờ thao tác dashboard thủ công)** — Đã hoàn tất toàn bộ cấu hình code, Blueprint `render.yaml`, script sinh secret và runbook. Chưa có Vercel CLI auth, thông số SMTP sandbox và xác nhận khởi tạo DB/service thật trên Render nên các bước tạo dịch vụ cloud và smoke test trên trình duyệt ẩn danh cần người dùng thực hiện theo hướng dẫn.

### 5.7. Hướng dẫn Rollback khi triển khai thất bại

1. **Vercel (`ctbs-web`)**: Vào Vercel Dashboard → **Deployments** → chọn bản deployment ổn định gần nhất → **Instant Rollback**.
2. **Render (`ctbs-api`, `ctbs-payment`, `ctbs-notification`)**: Vào Render Dashboard → **Events / Deploys** → chọn deploy thành công trước đó → **Rollback to this deploy**.
3. **Database**: Nếu migration gây lỗi, chạy rollback Knex trên DB preview (`npm run db:rollback --workspace @ctbs/<service> -- --env production`) hoặc khôi phục snapshot trên Render Managed PostgreSQL.
