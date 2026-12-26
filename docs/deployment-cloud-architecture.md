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

## 5. Triển khai tự động Frontend SPA lên Vercel qua GitHub Actions (External CI/CD)

### 5.1. Lý do tắt Git auto-deploy mặc định trên Vercel

- Trong [`vercel.json`](../vercel.json), khóa `"git": { "deploymentEnabled": false }` được bật để **tắt tích hợp tự động deploy trực tiếp từ Git webhook của Vercel**.
- Việc này ngăn Vercel gắn trạng thái lỗi đỏ (**`Deployment was blocked`**) lên các Pull Request của thành viên không thuộc team Vercel gói Hobby khi repository ở chế độ private.
- Toàn bộ cấu hình build monorepo (`@ctbs/shared` rồi `@ctbs/web`), thư mục xuất `apps/web/dist`, header bảo mật và rewrite proxy (`/api/*`, `/share/*` về Render, fallback `/*` về `/index.html`) được giữ nguyên trong `vercel.json`.

### 5.2. Pipeline deploy chính thức qua GitHub Actions

Workflow [`.github/workflows/deploy-vercel.yml`](../.github/workflows/deploy-vercel.yml) chạy trên `push` vào `main` và hỗ trợ kích hoạt thủ công (`workflow_dispatch`) theo quy trình External CI/CD chính thức của Vercel:

1. Kiểm tra đủ 3 biến bí mật bắt buộc trước khi build.
2. Checkout mã nguồn, cài đặt Node.js theo `.nvmrc` và `npm ci --no-audit`.
3. `vercel pull --yes --environment=production` để tải cấu hình và biến môi trường dự án từ Vercel.
4. `vercel build --prod` để build artifact tĩnh vào `.vercel/output`.
5. `vercel deploy --prebuilt --prod` để tải artifact đã build lên Vercel Production và ghi URL deployment vào GitHub Step Summary.

### 5.3. Bí mật cần cấu hình trong GitHub Actions

Vào **Repository Settings → Secrets and variables → Actions → New repository secret** và thêm:

| Tên Secret | Cách lấy giá trị |
| --- | --- |
| `VERCEL_TOKEN` | Vercel **Account Settings → Tokens → Create Token** (scope phù hợp với team `motruong's projects`). |
| `VERCEL_ORG_ID` | Chạy `npx vercel link` tại thư mục gốc repo (tài khoản chủ team), đọc trường `orgId` trong `.vercel/project.json`. |
| `VERCEL_PROJECT_ID` | Đọc trường `projectId` trong `.vercel/project.json` sau khi chạy `npx vercel link`. |

*(Thư mục `.vercel/` đã được thêm vào `.gitignore` và `.prettierignore` để không vô tình commit cấu hình local.)*

### 5.4. Lưu ý chính sách Vercel Hobby trên repository private

Với repository **private** thuộc team **Vercel Hobby**, Vercel vẫn kiểm tra quyền sở hữu team đối với author của commit được triển khai (bao gồm cả merge commit trên `main`). Để deployment `main` luôn thành công qua pipeline trên, áp dụng một trong ba phương án chính thức của Vercel:

1. Quy ước chỉ chủ team Vercel (`@MoTruong`) bấm **Merge pull request** vào `main`.
2. Chuyển repository sang chế độ **Public** (Vercel cho phép collaborator miễn phí trên repo public).
3. Nâng cấp lên **Vercel Pro** và thêm các thành viên nhóm vào team.

---

## 6. Sơ đồ Kiến trúc & Luồng Request trên Cloud

```mermaid
flowchart LR
  User["Người dùng (Browser)"] -->|"HTTPS (SPA, F5 fallback)"| Vercel["Vercel SPA (apps/web)"]
  Vercel -->|"/api/* & /share/* rewrite"| API["Render Web Service (ctbs-api)"]
  API -->|"X-API-Key"| Payment["Render Service (ctbs-payment)"]
  Payment -->|"HMAC Webhook"| API
  API -->|"Ed25519 JWT"| Notification["Render Service (ctbs-notification)"]
  Notification -->|"SMTP TLS"| SMTP["Cloud SMTP Sandbox (Mailtrap)"]
  API -->|"SSL (DB_SSL=true)"| PG[("Render PostgreSQL 17")]
  Payment -->|"SSL"| PG
  Notification -->|"SSL"| PG
```

- **Luồng đặt vé & thanh toán:** Browser → Vercel SPA → `ctbs-api` (`/api/v1/seat-holds`, `/api/v1/bookings`) → `ctbs-payment` tạo phiên thanh toán → người dùng xác nhận thanh toán → `ctbs-payment` gửi HMAC webhook (`POST /api/v1/webhooks/payment`) về `ctbs-api` → `ctbs-api` xác nhận đơn và cấp mã QR.
- **Luồng gửi email:** `ctbs-api` ký JWT Ed25519 (`aud=notification`, `exp <= 60s`) gọi `ctbs-notification` → `ctbs-notification` gửi email qua SMTP sandbox (`Mailtrap` trên Cloud, `Mailpit` ở local).

---

## 7. Hướng dẫn Triển khai (Vercel & Render)

### 7.1. Vercel (Frontend SPA)

- **Root Directory:** `.` (monorepo root)
- **Install Command:** `npm ci --no-audit`
- **Build Command:** `npm run build --workspace @ctbs/shared && npm run build --workspace @ctbs/web`
- **Output Directory:** `apps/web/dist`
- **Environment Variables:** `VITE_API_BASE_URL=/api/v1` (hoặc URL HTTPS công khai của `ctbs-api` + `/api/v1`; trong `vercel.json` đã cấu hình rewrite `/api/*` và `/share/*` sang `https://ctbs-api-wqis.onrender.com` và fallback `/*` → `/index.html` để F5 tại route con không bị 404).

### 7.2. Render (Backend Services & PostgreSQL 17)

1. **PostgreSQL 17:** Tạo Managed PostgreSQL 17 trên Render, tạo 3 database cô lập (`cinema_api`, `cinema_payment`, `cinema_notification`) với role riêng và bật extension `btree_gist`, `pg_trgm`, `unaccent` trên `cinema_api`.
2. **3 Docker Services (`services/api/Dockerfile`, `services/payment/Dockerfile`, `services/notification/Dockerfile`):**
   - Các service đọc `PORT` (hoặc `API_PORT`, `PAYMENT_PORT`, `NOTIFICATION_PORT`) và bind `0.0.0.0`.
   - Cấu hình `NODE_ENV=production`, `DB_SSL=true`, `TRUST_PROXY=1`, `AUTH_COOKIE_SECURE=true`, `CORS_ORIGIN=https://cinema-ticket-booking-system-woad.vercel.app`, `API_PUBLIC_URL=https://ctbs-api-wqis.onrender.com`.
   - Chạy migration trước khi start (hoặc qua Render Pre-Deploy Command):
     - `npm run db:migrate --workspace @ctbs/api -- --env production`
     - `npm run db:migrate --workspace @ctbs/payment -- --env production`
     - `npm run db:migrate --workspace @ctbs/notification -- --env production`
   - Seed dữ liệu demo (chỉ khi cần nạp/làm mới dữ liệu demo với `SEED_DEMO_PASSWORD` cấu hình trên Render):
     - `npm run db:seed --workspace @ctbs/api -- --env development` (hoặc script seed an toàn cho demo).

---

## 8. Quy trình Kiểm thử & Khôi phục (Verification & Recovery)

### 8.1. Checklist Kiểm thử Cloud

1. **Health check:** `GET https://ctbs-api-wqis.onrender.com/health` trả HTTP `200` (`status: ok`, `checks.database: ok`).
2. **Swagger UI:** `GET https://ctbs-api-wqis.onrender.com/docs/` tải thành công (`200`).
3. **SPA Deep Link & F5:** Truy cập trực tiếp `https://cinema-ticket-booking-system-woad.vercel.app/movies` và nhấn `F5` không bị `404`.
4. **API Proxy & Catalog:** `GET https://cinema-ticket-booking-system-woad.vercel.app/api/v1/movies` trả dữ liệu phim từ PostgreSQL trên Render.
5. **Login, Booking, Checkout, Email & QR:** Kiểm tra trên trình duyệt sạch sau khi cập nhật dữ liệu suất chiếu còn hạn (`starts_at > now()`) và xác nhận email trong SMTP sandbox (Mailtrap).

### 8.2. Xử lý sự cố & Rollback

| Sự cố | Cách xử lý |
| --- | --- |
| **Frontend deploy thất bại** | Kiểm tra log workflow `Deploy Web to Vercel` (GitHub Actions); xác minh đủ `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`; rollback bằng Vercel **Deployments → Instant Rollback**. |
| **Backend không healthy** | Kiểm tra Render Logs; xác minh `HEALTH` `/health`, `PORT` binding và biến môi trường bắt buộc (fail-fast khi thiếu env). |
| **Lỗi kết nối Database** | Kiểm tra `DB_SSL=true`, connection string `*_DATABASE_URL` và trạng thái Render PostgreSQL instance. |
| **Lỗi Migration** | Xem log `Pre-Deploy`; hoàn tác bằng `npm run db:rollback --workspace @ctbs/<service>` nếu cần và sửa migration trước khi deploy lại. |
| **Email không gửi được** | Kiểm tra `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` (dùng SMTP sandbox trên Cloud, không dùng `mailpit`). |
| **Rollback Render & DB** | Trên Render Dashboard chọn **Rollback to previous deploy**; với dữ liệu dùng **Render PostgreSQL Backups / Point-in-Time Recovery** (theo gói dịch vụ). |

---

## 9. Thông tin Triển khai (Deployment Information)

- **Ngày kiểm tra thực tế:** `2026-12-26`
- **Git Commit SHA (`main`):** `776e46e0d50aa338d46b250898978a86e7897f93`
- **Frontend URL (Vercel Production):** https://cinema-ticket-booking-system-woad.vercel.app
- **Backend Core API URL (Render):** https://ctbs-api-wqis.onrender.com
- **Swagger UI URL:** https://ctbs-api-wqis.onrender.com/docs
- **Database:** Render Managed PostgreSQL 17
- **Trạng thái xác minh:**
  - Frontend SPA + deep link `/movies` + API rewrite proxy: **Đã xác minh hoạt động (HTTP 200)**
  - Core API `/health` (`database: ok`) & Swagger UI `/docs/`: **Đã xác minh hoạt động (HTTP 200)**
  - Luồng Login, Booking, Checkout, Payment Webhook, Email/QR trên Cloud: **Chưa thể xác minh đầy đủ** vì không có quyền truy cập Render/Vercel Dashboard & Mailtrap inbox để kiểm tra/làm mới suất chiếu demo trên Cloud DB (suất chiếu hiện tại trên Cloud có `startsAt` ở `2026-12-16`).
