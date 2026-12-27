# Bằng chứng Bảo mật & Đo đạc Thực tế — TV1 (`Trường`) (`S3-33`)

Tài liệu này ghi nhận kết quả kiểm chứng thực tế cho 3 nhóm yêu cầu bảo mật thuộc phạm vi phụ trách/đối chiếu của **TV1 · Trường (`MoTruong`)** theo mục 3.1 của `docs/web-project-short.md`:

- **Nhóm 3**: Phân quyền (RBAC) & Chống IDOR.
- **Nhóm 6**: Chống Denial of Service (DoS) & Giới hạn tài nguyên.
- **Nhóm 8**: An toàn dữ liệu từ server đến client & HTTP Headers (đối chiếu TV1 / TV3).
- **Phụ lục đo đạc thực tế**: độ bao phủ `services/api` (`v8`), `npm audit`, dung lượng bundle tải ban đầu `apps/web/dist` (`gzip`), và rà soát chuỗi bí mật trong `dist/`.

> **Cơ sở mã nguồn & nguyên tắc trung thực**: Toàn bộ kết quả đo đạc chạy trực tiếp trên nhánh `docs/security-evidence-tv1` (tách từ `origin/main` tại commit `776e46e`) trong môi trường local không kết nối CSDL cloud (`NODE_ENV` không đặt `DATABASE_URL` / `TEST_DATABASE_URL`). Mọi mục bị skip (9 tệp `*.db.test.ts`), lỗi môi trường Node cục bộ (10 tệp `jsdom` trên Node `v22.14.0`), hoặc chưa kiểm chứng trên cloud thật đều được đánh dấu rõ ràng. Riêng quyết định **A4** đã được chốt và triển khai trên **PR `#83`** (nhánh `fix/staff-bookings-rbac`, đã được approve, chờ merge vào `main` — xem mục 1.3). Tài liệu **không chứa** bí mật, token, mật khẩu hoặc PII thật.

---

## 1. Nhóm 3 — Phân quyền (RBAC) & Chống IDOR (`TV1 · Trường`)

### 1.1. Cơ chế bảo vệ trong mã nguồn

- `services/api/src/middlewares/authenticate.ts`: xác thực Bearer JWT (`HS256`, `iss`, `aud`, `exp`, hạn 15 phút), từ chối thiếu/sai token (`401`) và gắn `Cache-Control: no-store`.
- `services/api/src/middlewares/authorize.ts`: kiểm tra `req.auth.role` ở server trên từng endpoint được bảo vệ (`401` nếu chưa xác thực, `403` nếu sai vai trò).
- `services/api/src/middlewares/scope-to-cinema.ts`: cưỡng chế cô lập theo `cinemaId` đối với `staff` và `manager` qua `params`, `query`, `body` hoặc resolver bất đồng bộ (`resolveCinemaId`), chặn xung đột `cinemaId` giữa các nguồn đầu vào và fail-closed `403` với `customer`.
- `services/api/src/repositories/bookings.ts`: kiểm tra quyền sở hữu cho `customer` (`user_id = actorUserId`), phạm vi rạp cho `manager` (`staff` được siết chỉ xem đơn của chính mình tại PR `#83`) và trả `null` (HTTP `404 BOOKING_NOT_FOUND`) khi truy cập đơn của người khác nhằm chống dò mã đặt chỗ (anti-IDOR).
- Gắn guard trên các router lõi: `routes/admin-users.ts` (`admin`), `routes/admin-catalog.ts` (`admin`), `routes/reports.ts` (`manager`, `admin` + `scopeToCinema`), `routes/showtime-ops.ts` (`staff`, `manager`, `admin` cho `/attendees`; `manager`, `admin` cho `POST /showtimes` và `PATCH /showtimes/:id/status`), `routes/tickets.ts` (`staff`, `manager`, `admin` + `scopeToCinema`), `routes/bookings.ts`.

### 1.2. Kết quả kiểm thử RBAC & IDOR (Vitest + Supertest)

| Tình huống kiểm thử (Mục 3.1) | Tệp kiểm thử | Tên test case chính xác | Kỳ vọng | Thực tế |
| --- | --- | --- | --- | --- |
| Middleware xác thực thiếu/sai Bearer token | `services/api/tests/auth-middlewares.test.ts` | `createAuthenticateMiddleware returns 401 AUTH_MISSING_TOKEN when Authorization header is absent` / `createAuthenticateMiddleware returns 401 AUTH_INVALID_TOKEN when Bearer token is malformed or invalid` | `401` | `401` (PASS) |
| Middleware `authorize` bắt buộc vai trò | `services/api/tests/auth-middlewares.test.ts` | `authorize throws when initialized without roles and enforces 401/403/next` | `401` / `403` | `401` / `403` (PASS) |
| Manager/Staff truy cập chéo cụm rạp A → B | `services/api/tests/auth-middlewares.test.ts` | `scopeToCinema denies cross-cinema access via params, query, body, or async resolver with 403` | `403` | `403` (PASS) |
| Xung đột `cinemaId` giữa params/query/body | `services/api/tests/auth-middlewares.test.ts` | `scopeToCinema rejects conflicting cinemaId values across request inputs` | `403` | `403` (PASS) |
| Fail-closed khi gọi `scopeToCinema` với `customer` | `services/api/tests/auth-middlewares.test.ts` | `scopeToCinema fails closed with 403 when invoked for customer role` | `403` | `403` (PASS) |
| Customer/non-admin gọi 10 API quản trị catalog | `services/api/tests/admin-catalog.routes.test.ts` | `rejects unauthenticated (401), expired (401), and non-admin (403) requests across all 10 admin endpoints` | `401` / `403` | `401` / `403` (PASS) |
| Customer/non-admin gọi toàn bộ API `/api/v1/users` | `services/api/tests/admin-users.routes.test.ts` | `enforces 401 and 403 RBAC with Cache-Control: no-store across all /api/v1/users endpoints` | `401` / `403` | `401` / `403` (PASS) |
| Admin tự khóa/hạ quyền chính mình, gán sai rạp | `services/api/tests/admin-users.routes.test.ts` | `rejects missing/invalid cinema assignments, unknown ids, conflicts, and admin self-lock/demotion` | `400` / `403` / `404` / `409` | Đạt (PASS) |
| Customer/Staff gọi báo cáo doanh thu (`GET /reports/revenue`) | `services/api/tests/reports.routes.test.ts` | `rejects unauthenticated (401), malformed/expired (401), and customer/staff (403) with no-store` | `401` / `403` | `401` / `403` (PASS) |
| Manager rạp A đọc báo cáo doanh thu rạp B | `services/api/tests/reports.routes.test.ts` | `enforces manager cinema scope (default own cinema, allow matching, reject other cinema 403)` | `403` | `403` (PASS) |
| Chặn giả mạo `cinemaId` qua body của `GET /reports/revenue` & `/occupancy` | `services/api/tests/reports.routes.test.ts` | `ignores cinemaId in GET request body and filters both b.cinema_id and s.cinema_id when queried` / `enforces manager cinema scope and ignores GET body cinemaId spoofing` | `200` (bỏ qua body) / `403` | Đạt (PASS) |
| Tạo suất chiếu & đổi trạng thái sai vai trò hoặc khác rạp | `services/api/tests/seat-holds-showtime-ops.routes.test.ts` | `requires authentication (401) and manager/admin role (403) and enforces scopeToCinema on POST /showtimes` / `enforces scopeToCinema, 400 validation, 404 lookup and status updates on PATCH /showtimes/:id/status` | `401` / `403` | `401` / `403` (PASS) |
| Xem danh sách khán giả khác rạp (`GET /showtimes/:id/attendees`) | `services/api/tests/seat-holds-showtime-ops.routes.test.ts` | `blocks cross-cinema staff and manager with 403 without leaking attendee data` | `403` | `403` (PASS) |
| Chưa đăng nhập / `customer` gọi `POST /api/v1/tickets/check-in` | `services/api/tests/ticket-check-in.routes.test.ts` | `returns 401 when unauthenticated` / `returns 403 for customer role` | `401` / `403` | `401` / `403` (PASS) |
| Staff/Manager soát vé suất chiếu của rạp khác | `services/api/tests/ticket-check-in.routes.test.ts` | `returns 403 when staff or manager targets a showtime in another cinema` | `403` | `403` (PASS) |
| Soát vé lặp (`409`) hoặc sai suất chiếu cùng rạp (`422`) | `services/api/tests/ticket-check-in.routes.test.ts` | `propagates 409 conflict and 422 showtime mismatch errors from repository` | `409` / `422` | `409` / `422` (PASS) |
| `GET /api/v1/bookings` chưa đăng nhập / manager xem rạp khác | `services/api/tests/bookings-webhook.routes.test.ts` | `enforces authentication and cinema scope on GET /api/v1/bookings` | `401` / `403` | `401` / `403` (PASS) |
| Đổi `bookingCode` truy cập đơn của người khác (anti-IDOR) | `services/api/tests/bookings-webhook.routes.test.ts` | `returns 404 anti-IDOR when GET /api/v1/bookings/:bookingCode does not belong to caller` | `404` | `404` (PASS) |
| Tra cứu công khai không kèm `guestManageToken` | `services/api/tests/bookings-webhook.routes.test.ts` | `returns masked PII with canManage: false and null QR on public lookup, and enforces rate limit 429` | `200` (masked, `canManage: false`, `ticketQrCode: null`) | Đạt (PASS) |
| Hủy đơn kiểm tra `guestManageToken` & chính sách | `services/api/tests/bookings-webhook.routes.test.ts` | `cancelBooking enforces guest token & policy and processPaymentWebhook issues opaque QR and email token for guests only` | Theo chính sách | Đạt (PASS) |

### 1.3. Quyết định A4 — Đã chốt Phương án 1 (`staff` truy cập `GET /api/v1/bookings`)

- **Hiện trạng trên `origin/main` (`776e46e`)**: Tại `services/api/src/routes/bookings.ts` (dòng 159–185 và 216–234), vai trò `staff` vẫn nằm trong `authorize('customer', 'staff', 'manager', 'admin')` và `repositories/bookings.ts` (dòng 816, 883) cho phép `staff` xem toàn bộ đơn đặt chỗ trong cụm rạp được gán (`scopedCinemaId`), kèm PII đầy đủ và `ticketQrCode`.
- **Đối chiếu đề bài**: Mục 2.1 của `docs/web-project-short.md` chỉ giao cho `staff` quyền *soát vé và xem danh sách khán giả các suất chiếu của cụm rạp mình* (`GET /api/v1/showtimes/:showtimeId/attendees`), còn quyền *xem đặt chỗ* thuộc `manager` và `admin`.
- **Trạng thái**: **Đã chốt Phương án 1 (siết chặt)** — triển khai tại **PR `#83`** (nhánh **`fix/staff-bookings-rbac`**, commit `0877049690cd6c9136f28f212cd542042f94fbe8`, đã được approve và chờ merge vào `main`): `staff` chỉ xem được đơn của chính mình (`user_id = actorUserId`, đồng nhất với `customer`, trả `404 BOOKING_NOT_FOUND` cho đơn người khác); `manager` giữ phạm vi rạp, `admin` giữ toàn hệ thống; `GET /api/v1/showtimes/:showtimeId/attendees` và `POST /api/v1/tickets/check-in` giữ nguyên (`21/21` tests pass tại `bookings-webhook.routes.test.ts` trên nhánh đó; chưa chạy `.db.test.ts` cục bộ).

---

## 2. Nhóm 6 — Chống DoS & Giới hạn tài nguyên (`TV1 · Trường`)

### 2.1. Bảng cấu hình bảo vệ & giới hạn tài nguyên trong mã nguồn

| Biện pháp | Nơi cấu hình / triển khai | Giá trị mặc định thực tế | Phản hồi khi vượt ngưỡng |
| --- | --- | --- | --- |
| Rate limit toàn cục (bỏ qua `/health`) | `services/api/src/lib/security.ts` (`createGlobalRateLimiter`) + `services/api/src/config/env.ts` | `300` req / `900_000 ms` (15 phút) | `429 RATE_LIMIT_EXCEEDED` |
| Rate limit đăng ký (`/auth/register`) | `services/api/src/routes/auth.ts` (`DEFAULT_RATE_LIMITS`) | `10` req / 15 phút | `429` + `Cache-Control: no-store` |
| Rate limit xác thực email (`/auth/verify-email`) | `services/api/src/routes/auth.ts` (`DEFAULT_RATE_LIMITS`) | `20` req / 15 phút | `429` + `Cache-Control: no-store` |
| Rate limit đăng nhập (`/auth/login`) | `services/api/src/routes/auth.ts` (`DEFAULT_RATE_LIMITS`) | `10` req / 15 phút | `429` + `Cache-Control: no-store` |
| Rate limit làm mới token (`/auth/refresh`) | `services/api/src/routes/auth.ts` (`DEFAULT_RATE_LIMITS`) | `60` req / 15 phút | `429` + `Cache-Control: no-store` |
| Rate limit quên mật khẩu (`/auth/forgot-password`) | `services/api/src/routes/auth.ts` (`DEFAULT_RATE_LIMITS`) | `5` req / 15 phút | `429` + `Cache-Control: no-store` |
| Rate limit đặt lại mật khẩu (`/auth/reset-password`) | `services/api/src/routes/auth.ts` (`DEFAULT_RATE_LIMITS`) | `10` req / 15 phút | `429` + `Cache-Control: no-store` |
| Rate limit giữ ghế (`POST /api/v1/seat-holds`) | `services/api/src/config/env.ts` + `services/api/src/routes/seat-holds.ts` | `20` req / `60_000 ms` (1 phút) | `429` + `Cache-Control: no-store` |
| Rate limit tạo đơn (`POST /api/v1/bookings`) | `services/api/src/config/env.ts` + `services/api/src/routes/bookings.ts` | `15` req / `60_000 ms` (1 phút) | `429` + `Cache-Control: no-store` |
| Rate limit tra cứu vé (`POST /api/v1/bookings/lookup`) | `services/api/src/config/env.ts` + `services/api/src/routes/bookings.ts` | `20` req / `60_000 ms` (1 phút) | `429` + `Cache-Control: no-store` |
| Rate limit soát vé (`POST /api/v1/tickets/check-in`) | `services/api/src/config/env.ts` + `services/api/src/routes/tickets.ts` | `60` req / `60_000 ms` (1 phút) | `429` + `Cache-Control: no-store` |
| Giới hạn kích thước JSON/urlencoded body | `services/api/src/config/env.ts` (`JSON_BODY_LIMIT`) + `services/api/src/lib/errors.ts` | `100kb` | `413 PAYLOAD_TOO_LARGE` |
| Giới hạn phân trang (`pageSize`) | `packages/shared/src/schemas/common.ts` (`MAX_PAGE_SIZE`) | `1 <= pageSize <= 100` | `400 VALIDATION_ERROR` |
| `statement_timeout` của PostgreSQL | `services/api/src/db/config.ts`, `services/payment/src/db/config.ts`, `services/notification/src/db/config.ts` | `DB_STATEMENT_TIMEOUT_MS = 5000` ms (`SET statement_timeout = 5000; SET TIME ZONE 'UTC';`), `acquireConnectionTimeout: 5_000` | CSDL hủy truy vấn quá 5s |
| Timeout HTTP liên dịch vụ (S2S) | `services/api/src/lib/payment-client.ts` & `services/api/src/lib/notification-client.ts` | `AbortSignal.timeout(5_000)` ms (Payment tối đa `30_000` ms) | `504` / hủy pending booking (Payment), log lỗi không rollback đơn (Notification) |
| Chống giữ ghế ảo (anti-ghost holding) | `services/api/src/config/env.ts` + `services/api/src/repositories/seat-holds-showtimes.ts` | TTL `600s` (tối đa `3600s`); tối đa `8` ghế hoạt động/user, `16` ghế hoạt động/IP; loại trừ `hold_token` theo đúng cặp `(showtime_id, hold_token)` | `429 SEAT_HOLD_LIMIT_EXCEEDED` (`409` xung đột ghế/suất chiếu, `422` vi phạm ghế lẻ/ghế đôi) |

### 2.2. Kết quả kiểm thử Nhóm 6

| Tình huống kiểm thử | Tệp kiểm thử | Tên test case chính xác | Kết quả |
| --- | --- | --- | --- |
| Rate limit toàn cục `429` (bỏ qua `/health`) | `services/api/tests/app.test.ts` | `enforces global rate limiting with 429 while skipping /health probes` | `429` / `/health` `200` (PASS) |
| Body quá lớn trả `413 PAYLOAD_TOO_LARGE` | `services/api/tests/app.test.ts` | `returns 413 PAYLOAD_TOO_LARGE when request body exceeds configured limit` | `413` (PASS) |
| JSON lỗi cú pháp trả `400 INVALID_JSON` | `services/api/tests/app.test.ts` | `returns 400 INVALID_JSON for malformed JSON bodies` | `400` (PASS) |
| Rate limit `/auth/login` và `/auth/forgot-password` | `services/api/tests/auth-routes.test.ts` | `enforces route-level rate limits on /auth/login and /auth/forgot-password (429)` | `429` + `no-store` (PASS) |
| Rate limit tạo đơn & lỗi Payment timeout (`504`) | `services/api/tests/bookings-webhook.routes.test.ts` | `returns 400 for invalid payload and 429 when booking rate limit is exceeded` / `marks pending booking cancelled if Payment Service times out (504)` | `429` / `504` (PASS) |
| Rate limit tra cứu vé (`POST /bookings/lookup`) | `services/api/tests/bookings-webhook.routes.test.ts` | `returns masked PII with canManage: false and null QR on public lookup, and enforces rate limit 429` | `429` (PASS) |
| Rate limit giữ ghế (`POST /seat-holds`) | `services/api/tests/seat-holds-showtime-ops.routes.test.ts` | `enforces dedicated rate limiting (429) on POST /api/v1/seat-holds` | `429` (PASS) |
| Anti-ghost giữ ghế không thể lách bằng `hold_token` khác suất chiếu | `services/api/tests/seat-holds-showtime-ops.routes.test.ts` | `scopes anti-ghost hold_token exclusion to (showtime_id, hold_token) and rejects cross-showtime cap bypass` | Đạt (PASS) |
| Rate limit soát vé (`POST /tickets/check-in`) | `services/api/tests/ticket-check-in.routes.test.ts` | `enforces route-level rate limiting and returns 429 RATE_LIMIT_EXCEEDED` | `429` (PASS) |
| `pageSize=101` bị từ chối với `400` | `services/api/tests/public-catalog.routes.test.ts`, `services/api/tests/admin-users.routes.test.ts`, `services/api/tests/seat-holds-showtime-ops.routes.test.ts` | `GET /api/v1/showtimes` (`oversizedPage` tại dòng 401) / `lists and gets users with filters, search, whitelisted sorting, and pagination bounds` (dòng 570) / `validates showtimeId UUID (400), handles missing showtime (404), and validates query params (400)` (dòng 537) | `400` (PASS) |
| Kiểm chứng fail-fast env (`JSON_BODY_LIMIT`, rate limit, `TRUST_PROXY`) | `services/api/tests/env-and-logger.test.ts` | `parseApiEnv rejects invalid LOG_LEVEL, NODE_ENV, JSON_BODY_LIMIT, and rate-limit values` / `parseApiEnv parses valid TRUST_PROXY settings` | Đạt (PASS) |

> **Lưu ý kiểm thử thực tế**: Ràng buộc `statement_timeout` đã được xác nhận trong cấu hình pool Knex (`services/*/src/db/config.ts`) và `.env.example` (`DB_STATEMENT_TIMEOUT_MS=5000`), nhưng **chưa chạy** kiểm thử tải nặng thực tế trên PostgreSQL 17 cloud hoặc `autocannon` (`[mở rộng]`).

---

## 3. Nhóm 8 — Dữ liệu server → client & HTTP Headers (đối chiếu TV1 / TV3)

### 3.1. Các biện pháp đã triển khai & kiểm chứng

- **Loại bỏ trường nhạy cảm khỏi DTO (DTO stripping)**:
  - `auth-routes.test.ts` xác nhận `POST /auth/login` và `GET /auth/me` **không** chứa `passwordHash` hay `password_hash`; `tokenHash` được lưu dạng SHA-256 64 ký tự hex khác raw token.
  - `admin-users.routes.test.ts` xác nhận toàn bộ body phản hồi `POST /api/v1/users` và `GET /api/v1/users` không chứa `passwordHash`, đồng thời từ chối `sortBy=passwordHash`.
  - `env-and-logger.test.ts` kiểm chứng `pino` tự động redact các trường nhạy cảm (`*.password_hash`, `*.token_hash`, header xác thực, bí mật).
- **Che PII ở trang tra cứu công khai (`POST /api/v1/bookings/lookup`)**:
  - `services/api/src/lib/booking-helpers.ts` triển khai `maskCustomerName`, `maskCustomerEmail`, `maskCustomerPhone`.
  - Khi không có `guestManageToken` hợp lệ, server trả `canManage: false` và `ticketQrCode: null` trên mọi ghế (`bookings-webhook.routes.test.ts`).
- **Che lỗi `500` và lỗi DB ở `/health`**:
  - `services/api/src/lib/errors.ts` bắt mọi lỗi không phải `AppError` / lỗi client hợp lệ, ghi log phía server kèm `requestId` và chỉ trả `{ error: { code: "INTERNAL_SERVER_ERROR", message: "Internal server error" }, requestId }` (không lộ stack trace, SQL hay `password_hash`).
  - `/health` trả `503` khi DB probe thất bại nhưng không lộ chuỗi kết nối CSDL.
- **HTTP Security Headers (`helmet` & ẩn `X-Powered-By`)**:
  - `services/api/src/lib/security.ts` áp dụng 3 cấu hình Helmet tách biệt: API mặc định (`default-src 'self'; object-src 'none'; frame-ancestors 'none'`), `/docs` (cho phép inline cho Swagger UI) và `/share` (chặn `script-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`).
  - HSTS `maxAge: 31_536_000` (`includeSubDomains: true`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `app.disable('x-powered-by')`.
- **`Cache-Control: no-store` cho dữ liệu cá nhân / nhạy cảm**:
  - Gắn ở router cho `/api/v1/auth`, `/api/v1/users`, `/api/v1/bookings`, `/api/v1/tickets`, `/api/v1/reports`, `/api/v1/seat-holds`, `GET /api/v1/showtimes/:showtimeId/seats`, `GET /api/v1/showtimes/:showtimeId/attendees`, và khi trả `429` từ `createRouteRateLimiter`.
- **Cookie refresh token nghiêm ngặt** (khi `AUTH_COOKIE_SECURE=true`): `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api/v1/auth`.

### 3.2. Kết quả kiểm thử Nhóm 8

| Hạng mục kiểm thử | Tệp kiểm thử | Tên test case chính xác | Kết quả |
| --- | --- | --- | --- |
| Helmet headers & ẩn `X-Powered-By` | `services/api/tests/app.test.ts` | `applies Helmet security headers and suppresses X-Powered-By on API endpoints` | `nosniff`, `DENY`, CSP `default-src 'self'`, không có `x-powered-by` (PASS) |
| Strict CORS allowlist (không wildcard `*`) | `services/api/tests/app.test.ts` | `enforces strict CORS allowlist and handles preflight requests` | Origin lạ không được cấp `Access-Control-Allow-Origin` (PASS) |
| Che lỗi `500` (không lộ stack trace / SQL / `password_hash`) | `services/api/tests/app.test.ts` | `masks unexpected 500 errors without exposing stack traces or internal details` | `500 INTERNAL_SERVER_ERROR` sạch (PASS) |
| `/health` lỗi `503` không lộ thông tin kết nối DB | `services/api/tests/app.test.ts` | `GET /health returns 503 without leaking database connection details when probe fails` | `503` sạch (PASS) |
| DTO stripping + cookie attributes + `no-store` khi đăng nhập | `services/api/tests/auth-routes.test.ts` | `logs in with 15m HS256 JWT, sanitized DTO, Cache-Control: no-store, and strict cookie attributes` | Đạt (PASS) |
| Che `passwordHash` khi xem/cập nhật `/auth/me` & `/api/v1/users` | `services/api/tests/auth-routes.test.ts` / `services/api/tests/admin-users.routes.test.ts` | `serves GET/PATCH /auth/me with Cache-Control: no-store and revokes sessions on change-password and account lock` / `lists and gets users with filters, search, whitelisted sorting, and pagination bounds` | Đạt (PASS) |
| Che PII & cổng QR trên tra cứu công khai | `services/api/tests/bookings-webhook.routes.test.ts` | `lookupPublicBooking gates QR exposure by guest token and booking status while keeping PII masked` | Đạt (PASS) |
| Không log raw token / bí mật trong webhook & logger | `services/api/tests/bookings-webhook.routes.test.ts` / `services/api/tests/env-and-logger.test.ts` | `accepts valid HMAC webhook, dispatches opaque QR and guest manage link for guest bookings, and avoids logging raw tokens` / `createLogger writes structured JSON with service metadata and redacts sensitive fields` | Đạt (PASS) |

---

## 4. Phụ lục đo đạc thực tế

Mọi số liệu dưới đây được ghi nhận trực tiếp từ lệnh chạy trên nhánh `docs/security-evidence-tv1` (`776e46e`), môi trường local Node.js `v22.14.0` / npm `10.9.2`.

### 4.1. Độ bao phủ `services/api` (`env -u TEST_DATABASE_URL -u DATABASE_URL npm test`)

- **Tóm tắt Vitest**:
  - `Test Files`: **`58 passed | 9 skipped (67)`** (kèm **`10 errors`** từ 10 tệp `jsdom` của `apps/web` — xem mục 5).
  - `Tests`: **`659 passed | 45 skipped (704)`**.
  - `Duration`: `21.37s`.
  - **9 tệp DB integration bị skip (chưa kết nối PG17 kiểm thử)**: `admin-catalog.db.test.ts` (4), `admin-users.db.test.ts` (4), `auth.db.test.ts` (2), `bookings-webhook.db.test.ts` (3), `public-catalog.db.test.ts` (6), `reports.db.test.ts` (7), `seat-holds-showtime-ops.db.test.ts` (6), `ssr-share.db.test.ts` (6), `ticket-check-in.db.test.ts` (7) — tổng **45 tests**.

- **Bảng coverage `v8` (`services/api/src/**`, ngưỡng bắt buộc `lines >= 60%`)**:

| Phân khu | % Stmts | % Branch | % Funcs | % Lines |
| --- | ---: | ---: | ---: | ---: |
| **All files** | **81.05%** | **72.78%** | **86.36%** | **81.00%** |
| `src` (`app.ts`: 100%) | 53.53% | 86.92% | 25.00% | 53.53% |
| `src/auth` | 60.19% | 59.74% | 54.02% | 60.03% |
| `src/config` | 92.24% | 87.71% | 100.00% | 92.24% |
| `src/db` | 100.00% | 100.00% | 100.00% | 100.00% |
| `src/docs` | 92.85% | 90.47% | 100.00% | 92.85% |
| `src/lib` (`security.ts`: 100%) | 93.41% | 88.97% | 96.07% | 93.75% |
| `src/middlewares` (`authorize.ts`: 100%) | 88.03% | 86.84% | 100.00% | 88.03% |
| `src/repositories` | 71.50% | 53.94% | 90.36% | 71.08% |
| `src/routes` | 96.57% | 82.58% | 94.73% | 96.57% |
| `src/ssr` | 94.28% | 79.83% | 100.00% | 94.81% |

→ **Đạt mục tiêu `>= 60%`** (Lines: **`81.00%`**, Statements: **`81.05%`**, Branches: **`72.78%`**, Functions: **`86.36%`**) ngay cả khi chưa cộng coverage từ 9 tệp `*.db.test.ts` (đặc biệt `src/auth/repository.ts` và `src/repositories/seat-holds-showtimes.ts`).

### 4.2. Kiểm tra lỗ hổng phụ thuộc (`npm audit --audit-level=high --include=dev`)

- **Exit code**: `0` (PASS — không có lỗ hổng `moderate`, `high` hoặc `critical`).
- **Chi tiết**: **`1 low severity vulnerability`**:
  - Gói: `minimatch 11.0.6 - 11.0.9`
  - Đường dẫn: `node_modules/@typescript-eslint/typescript-estree/node_modules/minimatch` (chỉ thuộc `devDependencies` / ESLint toolchain, không đóng gói vào runtime server hay SPA `dist/`).
  - Advisory: `GHSA-3924-r96c-gp9w` (*Proto Key Bypasses Cache-Key Weighting in minimatch's Shared Matcher Cache*).
  - Khắc phục: `npm audit fix` (sẽ cân nhắc cập nhật riêng, không nằm trong phạm vi PR tài liệu này).

### 4.3. Dung lượng bundle tải ban đầu `apps/web/dist` (`npm run build`)

Đối chiếu các tài nguyên được tham chiếu trực tiếp trong `apps/web/dist/index.html` (`<= 250 KB gzip`):

| Tệp tài nguyên initial entry | Raw (Bytes) | Raw (KB) | Gzip level 9 (Bytes) | Gzip level 9 (KB) | Vite reporter gzip |
| --- | ---: | ---: | ---: | ---: | ---: |
| `assets/index-CT2cFwWY.js` | `562,372` | `549.19` | `169,922` | `165.94` | `171.94 kB` |
| `assets/rolldown-runtime-BLXQ4ufn.js` | `779` | `0.76` | `448` | `0.44` | `0.44 kB` |
| `assets/index-BioQ8e2H.css` | `60,950` | `59.52` | `11,189` | `10.93` | `11.33 kB` |
| **Tổng initial entry** | **`624,101`** | **`609.47`** | **`181,559`** | **`177.30`** | **`~183.71 kB`** |

- **Đánh giá**: **ĐẠT** yêu cầu bundle tải ban đầu **`<= 250 KB (gzip)`** (dư biên `~72.7 KB` ở gzip level 9).
- **Ghi chú tách chunk**: `assets/common-hJWaH7g_.js` (`262,674 B` raw / `59.75 kB` gzip) là chunk lazy dùng chung, không nằm trong initial `index.html`; Vite có cảnh báo `index-CT2cFwWY.js` > 500 kB minified (nên lưu ý tiếp tục tối ưu code-splitting khi thêm `recharts` ở PR `#78`).

### 4.4. Rà soát chuỗi bí mật trong `apps/web/dist`

Quét toàn bộ `apps/web/dist` với biểu thức chính quy cho 9 mẫu nhạy cảm:
`JWT_SECRET`, `INTERNAL_API_KEY`, `PAYMENT_WEBHOOK_SECRET`, `SERVICE_TOKEN_PRIVATE_KEY`, `DATABASE_URL`, `SMTP_PASSWORD`, `MAILTRAP_API_TOKEN`, `postgresql://`, `BEGIN PRIVATE KEY`.

- **Kết quả**: **`NO_SECRET_MATCHES`** (0 kết quả trùng khớp).
- Ngoài ra kiểm tra không thấy `zod-to-openapi`, `OpenAPIRegistry` hay `extendZodWithOpenApi` trong `apps/web/dist/assets/*.js` (0 kết quả).

---

## 5. Hạng mục chưa kiểm chứng trực tiếp / Giới hạn trung thực

1. **9 tệp tích hợp CSDL (`services/api/tests/*.db.test.ts`, 45 test)**: bị skip khi chạy cục bộ do không truyền `DATABASE_URL` / `TEST_DATABASE_URL` để đảm bảo an toàn không chạm vào CSDL cloud. Cần lấy log xanh từ CI GitHub Actions (job `api-integration`, PostgreSQL 17).
2. **10 tệp kiểm thử `jsdom` của `apps/web`**: không khởi chạy được worker `forks` trên máy local Node **`v22.14.0`** (`TypeError: Cannot read properties of undefined (reading 'bind')`) do `jsdom@31.0.1` yêu cầu engine `^22.22.2 || ^24.15.0 || >=26.0.0`. Lưu ý `.nvmrc` hiện đang ghim `22.15.0` — cần đối chiếu kết quả job `Vitest` trên CI và cân nhắc nâng `.nvmrc` nếu cần. Danh sách 10 tệp: `AdminCatalogPages.test.tsx`, `ShowtimesPage.test.tsx`, `AdminTable.test.tsx`, `ops-routing.test.tsx`, `CheckInPage.test.tsx`, `SeatMap.test.tsx`, `AdminCinemasPage.test.tsx`, `LoginPage.test.tsx`, `MovieSearch.test.tsx`, `auth-token-store.test.ts`.
3. **Header HTTPS / HSTS trên bản cloud thực tế (Vercel / Render)**: mới xác nhận trên middleware Express qua Supertest; cần chụp lại `curl -sI` từ URL cloud sau khi triển khai PR `#54` (đã merge `1dac060`) & `#80`.
4. **Kiểm thử tải `autocannon` & `statement_timeout` thực tế trên PG17 cloud**: thuộc phạm vi `[mở rộng]` / kiểm thử hiệu năng `S3-30`, chưa thực thi trong tài liệu này.
5. **Quyết định `A4` (`staff` đọc `GET /api/v1/bookings`)**: đã chốt Phương án 1 và triển khai tại **PR `#83`** (nhánh `fix/staff-bookings-rbac`, commit `0877049690cd6c9136f28f212cd542042f94fbe8`, đã được approve, chờ merge vào `main` — xem mục 1.3).
6. **Phạm vi các nhóm bảo mật còn lại** (Nhóm 1, 2, 4, 5, 7, 9): sẽ được hợp nhất đầy đủ cùng phần của TV4/TV5 trong ma trận bảo mật tổng thể `S3-33`.
