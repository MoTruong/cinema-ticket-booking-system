# Ma trận Đối chiếu 9 Nhóm Bảo mật & Phụ lục Kiểm thử (`S3-33`)

> **Task:** `S3-33` · **Nhánh:** `docs/security-matrix` · **Chủ trì tổng hợp:** TV4 (Tuấn) · **Reviewer:** TV1 (Trường)  
> **Phụ thuộc:** `S3-19` (đã merge `#69`), `S3-27` (PR `#74`), `S3-30` (PR `#88`), `S3-31` (PR `#81`/`#82`)  
> **Tham chiếu gốc:** [Đề bài §3.1 Bảo mật & §3.2 Kiểm thử](web-project-short.md), [Kế hoạch Sprint 3 §4](sprint-3-plan.md), [Kiến trúc Auth & RBAC](auth-rbac-architecture.md)

---

## Nguyên tắc trung thực & Phạm vi kiểm chứng

- Mọi kết quả trong tài liệu này được chạy và kiểm chứng trực tiếp trên nhánh `docs/security-matrix` tách từ **`origin/main` (`0923ed4b3310ac207687d1426a01968e8ead5ba8`)** vào ngày **`2026-12-27`** trên Node **`v22.22.1`** / npm **`9.2.0`** cùng PostgreSQL **`17.12`** cô lập (`cinema-sec` → `cinema_api_test`).
- Đối chiếu và tích hợp bằng chứng TV1 (`@MoTruong`) từ `docs/security-evidence-tv1.md` (PR `#84`), bằng chứng Cloud Preview `S3-10` từ [`docs/deployment-cloud-architecture.md`](deployment-cloud-architecture.md) §5.6, và số liệu hiệu năng CSDL `S3-30` từ PR `#88` (`docs/performance.md`, commit `870ac5e`).
- **Quy ước trạng thái nghiêm ngặt**:
  - **`Đạt`**: Đã có kiểm thử tự động pass trên `0923ed4` (unit/route/DB hoặc rà quét tĩnh).
  - **`Đạt một phần / Có lỗi mở`**: Cơ chế bảo mật đã pass ở local, nhưng còn PR/Issue đang chờ merge hoặc còn bước xác nhận trên bản triển khai cuối (`S3-32`, `S3-34`).
  - **`Chưa chạy`**: Hạng mục chưa có lượt chạy thực tế trên commit chốt (tuyệt đối **không** ghi `Đạt`).
- Tài liệu **không** chứa JWT secret, mật khẩu DB, API key, raw refresh token hay dữ liệu PII thật.

---

## 1. Ma trận Tổng hợp 9 Nhóm Bảo mật (Mục 3.1)

| # | Nhóm bảo mật | Chủ bằng chứng | Đầu vào kiểm thử chính | Kỳ vọng theo §3.1 | Kết quả thực tế quan sát được | Tệp kiểm thử / Bằng chứng chính | Commit / PR đối chiếu | Trạng thái tổng thể | Lỗi còn mở / Hạng mục chưa chạy |
| :-: | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **1** | **Xác thực bằng JWT** | Tuấn (`TV4`) | Bearer token `alg=none`, `HS512`, sửa payload leo quyền `role`, sai chữ ký, sai `iss`/`aud`, hết hạn `exp`, sai bất biến `role`/`cinemaId`, `JWT_SECRET < 32B`, `TTL > 900s`, lưu token phía SPA | Hạn `<= 15m` in-memory; từ chối giả mạo với `401`; fail-fast khi boot | Toàn bộ test `auth-jwt.test.ts` (`17/17`), `auth-middlewares.test.ts` (`14/14`), `auth-token-store.test.ts` (`8/8`), `auth-session.test.ts` (`4/4`), `api-client.test.ts` (`4/4`) **PASS** | `services/api/tests/auth-jwt.test.ts`, `auth-middlewares.test.ts`, `apps/web/src/lib/auth-token-store.test.ts`, `apps/web/tests/auth-session.test.ts`, `api-client.test.ts` | `3b858f5`, `2c4bb08`, `636e06e` | **`Đạt` (Local unit/route/SPA)** | Chưa có biên bản smoke test JWT cuối sau đóng băng trên cloud (`S3-34`) |
| **2** | **Refresh token** | Tuấn (`TV4`) | Lưu SHA-256 64 hex, cookie `HttpOnly`/`Secure`/`SameSite`/`Path`, xoay vòng tạo token mới theo `family_id`, reuse token cũ & race đồng thời TOCTOU, đổi MK / đặt lại MK / khóa TK / logout | Reuse → `401` & thu hồi toàn bộ `family_id`; đổi MK/khóa TK → thu hồi phiên; `HttpOnly` & `Secure` ở prod | `auth-jwt.test.ts`, `auth-routes.test.ts` (`8/8`), `admin-users.routes.test.ts` (`5/5`), `auth.db.test.ts` (`2/2` PG17 `FOR UPDATE` race lock) **PASS**; F5 cloud preview **PASS** ở `chore/cloud-preview` | `services/api/tests/auth-jwt.test.ts`, `auth-routes.test.ts`, `auth.db.test.ts`, `admin-users.routes.test.ts`, `admin-users.db.test.ts` | `3b858f5`, `636e06e`, `1dac060` | **`Đạt` (Local & PG17) · Chờ tái kiểm cloud** | Cần chạy lại smoke test F5 `/auth/refresh` trên URL cloud sau khi merge PR `#80` (`S3-26`) & `S3-34` |
| **3** | **Phân quyền (RBAC) & Chống IDOR** | **Trường (`TV1`)** | `customer` gọi API `/users` hoặc catalog admin; `staff`/`manager` rạp A thao tác suất/vé/báo cáo rạp B; `customer` đổi `bookingCode` người khác; tra cứu không có `guestManageToken` | `401`/`403` từ server (`authorize`, `scopeToCinema`), `404` anti-IDOR cho đơn người khác, mask PII & `QR=null` | Pass trên toàn bộ route & DB suites (`admin-catalog`, `admin-users`, `reports`, `seat-holds-showtime-ops`, `ticket-check-in`, `bookings-webhook`); **tuy nhiên trên `origin/main` `0923ed4`, `staff` vẫn đọc được `GET /bookings` toàn rạp** | [`docs/security-evidence-tv1.md`](https://github.com/MoTruong/cinema-ticket-booking-system/pull/84), `bookings-webhook.*.test.ts`, `ticket-check-in.*.test.ts`, `admin-users.*.test.ts`, `reports.routes.test.ts` | `1c2d76d`, `1d4ef8b`, `1accd24`, **PR `#84`**, **PR `#83`** (`0877049`) | **`Đạt một phần — Còn PR #83 chờ merge`** | **A4 (`staff` đọc `/bookings`)** đã sửa ở **PR `#83`** (được approve, chờ merge vào `main`); cải tiến tùy chọn riêng: che bớt PII/QR ở `/attendees` |
| **4** | **Injection & XSS** | Tuấn (`TV4`) | Payload `' OR 1=1 --`, ký tự wildcard `%_\\`, tiếng Việt có/không dấu (NFC/NFD, `đ/Đ`) trong `q`, `sortBy`; `<script>` / `javascript:` trong phim, tên người đặt, email, SSR `/share/*` | SQLi thất bại / tham số hóa; allowlist `sortBy` → `400`; UI React/SSR/Email escape toàn bộ; URL chỉ cho phép `http:`/`https:` | `public-catalog.db.test.ts` (`6/6` PG17), `public-catalog.routes.test.ts`, `sql-search-helpers.test.ts` (`8/8`), `ssr-share.test.ts` (`16/16`), `ssr-share.db.test.ts` (`6/6`), `send-notification.test.ts` **PASS**; `0` `dangerouslySetInnerHTML` | `services/api/tests/sql-search-helpers.test.ts`, `public-catalog.db.test.ts`, `ssr-share.test.ts`, `ssr-share.db.test.ts`, `services/notification/tests/send-notification.test.ts` | `15ed203`, `7edc4a8`, `776e46e`, `ec241cb` | **`Đạt`** | Chưa có ghi chú lỗi mở trên `0923ed4`; kiểm tra lại SSR `/share/*` trên cloud ở `S3-32`/`S3-34` |
| **5** | **CSRF & CORS** | Vân (`TV2`) | Request tới `/auth/refresh` & `/auth/logout` thiếu `Origin` hoặc sai `Origin`; `CORS_ORIGIN=*` khi bật credentials; preflight `OPTIONS` trên API & Payment checkout | Thiếu/sai `Origin` → `403`; wildcard `*` bị chặn khi boot; chỉ origin allowlist có `Access-Control-Allow-Origin` | `auth-middlewares.test.ts`, `auth-routes.test.ts`, `app.test.ts`, `env-and-logger.test.ts`, `payment-flow.test.ts` (`OPTIONS 204`) **PASS**; Cloud Preview (`S3-10`) chạy thành công `Option A` với `SameSite=Strict` | `services/api/tests/auth-middlewares.test.ts`, `auth-routes.test.ts`, `app.test.ts`, `env-and-logger.test.ts`, `services/payment/tests/payment-flow.test.ts` | `aeeb4a2`, `3b858f5`, `1dac060`, `d26986c` | **`Đạt` (Backend/Payment + Cloud Preview) · Chờ `S3-32`** | **Vân (`S3-32`) chưa nộp báo cáo cuối** đối chiếu CSRF/CORS & SPA sau khi merge `#72`/`#80` |
| **6** | **Chống DoS & Giới hạn tài nguyên** | **Trường (`TV1`)** | Spam `/auth/login`, `/forgot-password`, `/seat-holds`, `/bookings`, `/lookup`, `/check-in`, toàn cục (`/health` miễn trừ); body `> 100kb`; `pageSize=101`; giữ `> 8` ghế cùng `userId`/`hold_token` khác suất; timeout S2S; `statement_timeout` | Vượt rate limit / trần giữ ghế → `429`; body lớn → `413`; `pageSize=101` → `400`; timeout Payment → `504`; PG `5000ms` | Toàn bộ unit/route/DB tests cho DoS **PASS** (`app.test.ts`, `auth-routes.test.ts`, `bookings-webhook.routes.test.ts`, `seat-holds-showtime-ops.*.test.ts`, `ticket-check-in.*.test.ts`, `db-config-and-schema.test.ts`) | `docs/security-evidence-tv1.md` (PR `#84`), `app.test.ts`, `seat-holds-showtime-ops.*.test.ts`, `ticket-check-in.*.test.ts`, `bookings-webhook.routes.test.ts` | `aeeb4a2`, `1d4ef8b`, `1accd24`, **PR `#84`**, **PR `#82`** | **`Đạt phần Unit/Route/DB`** | **`Chưa chạy`**: kiểm thử tải đồng thời `autocannon` (`[mở rộng]`) & thử `statement_timeout` trực tiếp trên Render PG17. Lưu ý PR `#82` mở `AUTH_LOGIN_RATE_LIMIT_MAX` riêng cho `NODE_ENV=test` |
| **7** | **Bảo mật Server-to-Server (S2S)** | Cường (`TV5`) | `Payment`: thiếu/sai/lặp `X-API-Key`; `Webhook`: sửa 1 byte raw body, sai chữ ký HMAC, lệch timestamp `> 300s`, phát lại `eventId` (đồng thời & tuần tự); `Notification`: thiếu token, sai `alg`/`key`, sai `aud`/`scope`, TTL `> 60s`, redirect HTTP | Sai key/HMAC/Ed25519 → `401`, sai scope → `403`, trùng sự kiện → idempotent `200`/`409` | `payment-webhook-and-clients.test.ts` (`9/9`), `notification-client.test.ts` (`9/9`), `bookings-webhook.routes.test.ts`, `services/payment/tests/*.test.ts` (`8/8` tệp), `services/notification/tests/service-auth.test.ts` (`34/34`) **PASS** | `services/api/tests/payment-webhook-and-clients.test.ts`, `notification-client.test.ts`, `services/payment/tests/api-key.test.ts`, `hmac.test.ts`, `replay-store.test.ts`, `payment-flow.test.ts`, `services/notification/tests/service-auth.test.ts` | `8edc984`, `95fc822`, `cd58dcc`, `e22976c` | **`Đạt` (Local unit/route)** | Cần tái diễn tập luồng webhook + Mailtrap sandbox trên Render ở bản release cuối (`S3-34`) |
| **8** | **Dữ liệu server → client & HTTP Headers** | Phong (`TV3`) / **Trường (`TV1`)** | Kiểm DTO `users`/`auth`/`bookings` không lộ `password_hash`/`token_hash`; `/lookup` mask PII & ẩn QR; lỗi `500` & `/health 503`; headers `helmet` CSP/HSTS/nosniff/DENY/`no-store`; tắt `X-Powered-By` | Ẩn hoàn toàn hash & stack/SQL; `Cache-Control: no-store` cho dữ liệu cá nhân/nhạy cảm; đủ HTTP security headers | `app.test.ts`, `auth-routes.test.ts`, `admin-users.routes.test.ts`, `bookings-webhook.routes.test.ts`, `reports.routes.test.ts`, `env-and-logger.test.ts`, `services/payment/tests/env-and-logger.test.ts` **PASS** | `docs/security-evidence-tv1.md` (PR `#84`), `app.test.ts`, `auth-routes.test.ts`, `bookings-webhook.routes.test.ts`, `env-and-logger.test.ts` | `aeeb4a2`, `1accd24`, **PR `#84`**, PR `#72` | **`Đạt phần Unit/Route — Chờ xác nhận Cloud cuối`** | **`Chưa chạy`** chụp header HTTPS/HSTS thực tế bằng `curl -sI` từ Vercel/Render ở commit cuối (`S3-34`); **PR `#72`** (`fix/guest-lookup`) và **#66/#68** đang xử lý ở phía FE |
| **9** | **Bí mật cấu hình & Thư viện** | Cường (`TV5`) | `npm audit --audit-level=high --include=dev`; quét 9 chuỗi bí mật & OpenAPI trong `apps/web/dist`; quét lịch sử git tìm `.env`; redact Pino log | `0` lỗ hổng `moderate`/`high`/`critical`; `0` bí mật trong `dist/` và git; `.gitignore` chặn `.env*` | `npm audit` exit `0` (`1 low` dev-only ở `minimatch` của ESLint); `0` secret match & `0` OpenAPI leak trong `dist/`; `0` `.env` trong git history; Pino redaction test **PASS** | `.github/workflows/ci.yml`, `env-and-logger.test.ts` (`api` & `payment`), kết quả quét thực tế Mục 3.3 | `99b7e5a`, `d26986c`, **PR `#81`**, **PR `#82`** | **`Đạt kiểm tra cục bộ — Còn PR CI chờ merge`** | Trên `origin/main` `0923ed4`, CI mới chạy `5/9` DB test & `2` E2E; cần merge **PR `#82`** (đủ `9/9` DB test), **#77/#79/#87/#81** (đủ `5/5` E2E & che log `sed`) |

---

## 2. Chi tiết Kiểm chứng từng Nhóm Bảo mật (`Nhóm 1 → Nhóm 9`)

> Nhóm 3, 6 và 8 đã được TV1 (Trường) lập hồ sơ chi tiết trong [`docs/security-evidence-tv1.md`](https://github.com/MoTruong/cinema-ticket-booking-system/pull/84) (PR `#84`) và được kiểm chứng chạy lại trực tiếp trên `origin/main` (`0923ed4`) cùng toàn bộ **9/9** DB integration test trên PostgreSQL 17. Phần dưới đây ghi chi tiết toàn diện cho từng nhóm (bao gồm phần TV4/TV2/TV5 do nhóm tổng hợp).

### 2.1. Nhóm 1 — Xác thực bằng JWT (`TV4 · Tuấn`)

- **Kiểm soát kỹ thuật:** Thư viện `jose` (`services/api/src/auth/jwt.ts`), whitelist thuật toán `ALLOWED_JWT_ALGORITHMS = ['HS256']`, kiểm tra `JWT_SECRET >= 32 byte` và `JWT_ACCESS_TTL_SECONDS <= 900` lúc khởi động (`loadAuthConfig`), bắt buộc claims `sub`, `role`, `cinemaId` (khớp bất biến `isValidRoleCinemaScope`), `iss`, `aud`, `exp`, `jti`; SPA (`apps/web/src/lib/auth-token-store.ts`) lưu `accessToken` thuần trong RAM.

| Đầu vào kiểm thử | Kỳ vọng | Kết quả thực tế | Tệp & Ca kiểm thử (`it(...)`) |
| --- | --- | --- | --- |
| Token hợp lệ `HS256`, TTL 15 phút | Xác thực thành công, trả `AuthPrincipal` đúng `exp - iat <= 900` | `PASS` | `services/api/tests/auth-jwt.test.ts`: `signs and verifies a valid HS256 15-minute access token with accurate AuthPrincipal` |
| Token `alg=none`, `HS512`, sửa payload leo quyền, sai chữ ký, sai `iss`/`aud` | Trả `401 AUTH_INVALID_TOKEN` | `PASS` (`401`) | `services/api/tests/auth-jwt.test.ts`: `rejects unsigned alg=none...`, `...HS512...`, `...tampered JWT payload...`, `...different secret...`, `...mismatched issuer or audience...` |
| Token hết hạn (`exp` quá hiện tại) | Trả `401 AUTH_TOKEN_EXPIRED` | `PASS` (`401`) | `services/api/tests/auth-jwt.test.ts`: `rejects expired access token with 401 AUTH_TOKEN_EXPIRED` |
| Sai cặp `role`/`cinemaId` (`staff` thiếu `cinemaId`, `customer` có `cinemaId`, `cinemaId=""` hoặc khoảng trắng) | Trả `401 AUTH_INVALID_TOKEN` | `PASS` (`401`) | `services/api/tests/auth-jwt.test.ts`: `rejects tokens violating role/cinemaId invariant...`, `rejects whitespace-only or empty string cinemaId claims...` |
| `JWT_SECRET < 32 bytes` hoặc `JWT_ACCESS_TTL_SECONDS > 900` | Throw lỗi khi khởi động và không in secret | `PASS` | `services/api/tests/auth-jwt.test.ts`: `rejects JWT_SECRET shorter than 32 bytes without leaking the secret value`, `rejects JWT_ACCESS_TTL_SECONDS > 900...` |
| Thao tác lưu/đọc/xóa `accessToken` trên SPA & silent refresh 401 | `localStorage`/`sessionStorage` có `0` lần ghi/đọc; đính `Authorization: Bearer` từ RAM | `PASS` (`0` chạm storage) | `apps/web/src/lib/auth-token-store.test.ts` (`8/8`), `apps/web/tests/api-client.test.ts` (`4/4`) |

### 2.2. Nhóm 2 — Refresh Token (`TV4 · Tuấn`)

- **Kiểm soát kỹ thuật:** Sinh token ngẫu nhiên `32 bytes` (`crypto.randomBytes`), chỉ lưu `SHA-256 hex` (`64` ký tự) trong `cinema_api.refresh_tokens`, xoay vòng (`rotation`) kèm khóa dòng `SELECT ... FOR UPDATE` trong transaction (`withTransaction`) và thu hồi toàn họ `family_id` (`revoked_reason = 'reuse_detected'`) khi phát hiện dùng lại hoặc race TOCTOU. Thu hồi toàn bộ token hoạt động khi `logout`, đổi/đặt lại mật khẩu (`password_changed`) hoặc khóa tài khoản (`account_locked`).

| Đầu vào kiểm thử | Kỳ vọng | Kết quả thực tế | Tệp & Ca kiểm thử (`it(...)`) |
| --- | --- | --- | --- |
| Sinh refresh token & kiểm tra cookie config | Opaque entropy cao, lưu digest 64 ký tự hex khác raw; cookie `httpOnly: true`, `sameSite: 'strict'`, `path: '/api/v1/auth'`, `secure: true` (prod) | `PASS` | `services/api/tests/auth-jwt.test.ts`: `generateRefreshToken produces high-entropy opaque token...`, `builds HttpOnly, Secure, SameSite=Strict refresh cookie options...`, `supports AUTH_COOKIE_SAME_SITE...` |
| Gửi lại refresh token đã được rotate (sequential & concurrent TOCTOU) | Trả `401 AUTH_REFRESH_REUSE_DETECTED`, commit thu hồi cả `family_id` trong PG17 | `PASS` (`401`) | `services/api/tests/auth-jwt.test.ts`, `services/api/tests/auth-routes.test.ts`, `services/api/tests/auth.db.test.ts` (`persists hashed tokens...`, `prevents concurrent refresh TOCTOU race...` trên PG17) |
| Đổi mật khẩu, đặt lại mật khẩu hoặc admin khóa tài khoản / đổi rạp | Thu hồi các phiên cũ, làm mới phiên bằng token cũ bị từ chối | `PASS` | `services/api/tests/auth-routes.test.ts` (`handles forgot-password...`, `serves GET/PATCH /auth/me...`), `services/api/tests/admin-users.routes.test.ts`, `admin-users.db.test.ts` |
| Khôi phục phiên khi F5 trang SPA (`/account/bookings`) | `bootstrapAuthSession` gọi `/auth/refresh` (single-flight) + `/auth/me` không chạm Web Storage | `PASS` | `apps/web/tests/auth-session.test.ts` (`4/4`); xác nhận cloud preview tại `docs/deployment-cloud-architecture.md` §5.6 |

### 2.3. Nhóm 3 — Phân quyền RBAC & Chống IDOR (`TV1 · Trường`, tham chiếu PR `#84` & PR `#83`)

- **Kiểm soát kỹ thuật:** Chuỗi middleware `authenticate` → `authorize(...roles)` → `scopeToCinema(options)` trên server; truy vấn đơn hàng lọc `user_id = actorUserId` (trả `404` anti-IDOR cho đơn người khác); tra cứu công khai mask PII và ẩn QR nếu thiếu `guestManageToken` hợp lệ (`crypto.timingSafeEqual`); Composite FK mức PostgreSQL chặn lệch `cinema_id`/`showtime_id`.
- **Tổng hợp bằng chứng đã chạy trên `0923ed4` + PR `#84`:** `auth-middlewares.test.ts` (`14/14`), `admin-catalog.routes.test.ts`, `admin-users.routes.test.ts`, `admin-users.db.test.ts`, `reports.routes.test.ts`, `reports.db.test.ts`, `seat-holds-showtime-ops.routes.test.ts`, `seat-holds-showtime-ops.db.test.ts`, `ticket-check-in.routes.test.ts` (`8/8`), `ticket-check-in.db.test.ts` (`7/7` — đồng thời 1 `200` + 1 `409`, khác suất `422`, khác rạp `403`/`404`, couple seat độc lập), `bookings-webhook.routes.test.ts` (`19/19`), `bookings-webhook.db.test.ts` (`3/3` — `404` anti-IDOR, replay token khác đơn bị chặn).
- **Lỗi mở / hành động đang chờ:** Quyết định **A4 (`staff` trên `GET /api/v1/bookings`)** đã chốt Phương án 1 và cài đặt trên **PR `#83`** (`fix/staff-bookings-rbac`, `0877049`, đã approve, chờ merge vào `main`). Trước khi PR `#83` merge, `staff` trên `0923ed4` vẫn xem được đơn theo rạp qua API `/bookings`.

### 2.4. Nhóm 4 — Injection & XSS (`TV4 · Tuấn`)

- **Kiểm soát kỹ thuật:** Mọi truy vấn DB đi qua Knex 3 với bind parameter (`?`); cột sắp xếp (`sortBy`, `sortOrder`) và `groupBy` được ánh xạ qua whitelist từ điển cố định (`MOVIE_SORT_COLUMN_MAP`, `ADMIN_USER_SORT_COLUMN_MAP`, `resolveRevenueGroupingSpec`), đầu vào kiểm chứng qua Zod 4; tìm kiếm tiếng Việt thoát wildcard bằng `escapeLikePattern` + `immutable_unaccent`; React tự escape mặc định (`0` lần dùng `dangerouslySetInnerHTML`); trang SSR `/share/*` và mẫu email HTML dùng `escapeHtml` + `sanitizeHttpUrl`.

| Đầu vào kiểm thử | Kỳ vọng | Kết quả thực tế | Tệp & Ca kiểm thử (`it(...)`) |
| --- | --- | --- | --- |
| `' OR 1=1 --`, `100%_\\`, `sortBy=invalid`, chuỗi có dấu/không dấu NFC/NFD (`đ`/`Đ`) | Parameterize an toàn trên PG17, `sortBy` ngoài whitelist trả `400`, ký tự LIKE không biến thành wildcard | `PASS` | `services/api/tests/sql-search-helpers.test.ts` (`8/8`), `public-catalog.routes.test.ts` (`GET /api/v1/movies rejects SQL injection on sortBy/sortOrder...`), `public-catalog.db.test.ts` (`protects against SQL injection on q and sortBy against real PostgreSQL 17`), `admin-users.routes.test.ts` |
| Payload `<script>alert(1)</script>`, `javascript:alert(1)`, `//evil.test` trong tên phim/đạo diễn/poster/hủy vé SSR | Escape thành HTML entity, loại bỏ URI nguy hiểm trên SSR `/share/movies` & `/share/showtimes` | `PASS` | `services/api/tests/ssr-share.test.ts` (`escapes HTML special characters...`, `allows only http/https URLs...`, `queries movies by slug ONLY... and escapes stored XSS`), `ssr-share.db.test.ts` (`escapes stored XSS payloads from PostgreSQL...`) |
| HTML injection trong email xác thực và email hủy/đặt vé | Escape HTML an toàn trong body email; từ chối QR hoặc link sai mã đơn (`400`) | `PASS` | `services/notification/tests/send-notification.test.ts` (`renders escaped HTML...`, `formats Vietnam time and escapes HTML in booking_cancelled...`, `rejects guestManageUrl scoped to a different bookingCode...`) |
| Quét `dangerouslySetInnerHTML` toàn bộ `apps/web/src/` | `0` lần xuất hiện | `PASS` (`NONE`) | Quét trực tiếp `grep -rn "dangerouslySetInnerHTML" apps/web/src/` trên `0923ed4` |

### 2.5. Nhóm 5 — CSRF & CORS (`TV2 · Vân`, tổng hợp cùng API/Payment tests)

- **Kiểm soát kỹ thuật:** Các route nghiệp vụ dùng header `Authorization: Bearer <token>` (không dùng cookie tự đính kèm); 2 route dùng cookie (`/api/v1/auth/refresh`, `/api/v1/auth/logout`) bắt buộc qua `createVerifyCookieOriginMiddleware` đối chiếu header `Origin` với `CORS_ORIGIN`; CORS backend (`createCorsMiddleware`) và Payment checkout (`PAYMENT_CHECKOUT_ORIGINS`) dùng allowlist chính xác và cấm `*`.

| Đầu vào kiểm thử | Kỳ vọng | Kết quả thực tế | Tệp & Bằng chứng |
| --- | --- | --- | --- |
| Request `/auth/refresh` hoặc `/auth/logout` thiếu `Origin` hoặc gửi từ `https://evil.example` | Từ chối `403 AUTH_CSRF_ORIGIN_FORBIDDEN` | `PASS` (`403`) | `services/api/tests/auth-middlewares.test.ts` (`createVerifyCookieOriginMiddleware...`), `services/api/tests/auth-routes.test.ts` (`enforces Origin CSRF check...`) |
| `CORS_ORIGIN=*` hoặc origin không hợp lệ khi boot | Throw lỗi cấu hình fail-fast | `PASS` | `services/api/tests/auth-jwt.test.ts`, `services/api/tests/env-and-logger.test.ts` |
| Preflight `OPTIONS` từ origin lạ vs origin trong allowlist | Origin lạ bị chặn; origin hợp lệ nhận header chính xác | `PASS` | `services/api/tests/app.test.ts` (`enforces strict CORS allowlist...`), `services/payment/tests/payment-flow.test.ts` (`allows configured browser origins to preflight checkout`) |
| Phiên Cloud Preview `Option A` (`SameSite=Strict`, proxy `/api/*` trên Vercel) | Đăng nhập → F5 giữ phiên, thanh toán `OPTIONS 204` + `POST 200` | `PASS` (nhánh `chore/cloud-preview`, `25/12/2026`) | `docs/deployment-cloud-architecture.md` §5.6 *(chờ báo cáo `S3-32` của Vân cho bản build cuối)* |

### 2.6. Nhóm 6 — Chống DoS & Giới hạn tài nguyên (`TV1 · Trường`, PR `#84`)

- **Cấu hình mặc định xác minh trong mã nguồn:** Global rate limit `300 req / 15m` (`services/api/src/config/env.ts`, miễn `/health`); per-route limits (`auth.ts`: login `10/15m`, register `10/15m`, forgot-password `5/15m`, reset-password `10/15m`, verify-email `20/15m`, refresh `60/15m`; `seat-holds`: `20/1m`; `bookings create`: `15/1m`; `bookings/lookup`: `20/1m`; `tickets/check-in`: `60/1m`); `JSON_BODY_LIMIT = 100kb` (`413`); `MAX_PAGE_SIZE = 100`; `DB_STATEMENT_TIMEOUT_MS = 5000` (`SET statement_timeout = 5000`); S2S HTTP timeout `5000 ms` (`AbortSignal.timeout`); anti-ghost hold (`TTL = 600s`, tối đa `8` ghế/user, `16` ghế/IP).
- **Tổng hợp bằng chứng:** Mọi ca rate limit (`429`), body limit (`413`), invalid JSON (`400`), `pageSize=101` (`400`), S2S Payment timeout (`504`), anti-ghost hold (`429 SEAT_HOLD_LIMIT_EXCEEDED` và khóa lách `hold_token` liên suất) đều **PASS** trong `app.test.ts`, `auth-routes.test.ts`, `bookings-webhook.routes.test.ts`, `seat-holds-showtime-ops.*.test.ts`, `ticket-check-in.*.test.ts`, `public-catalog.routes.test.ts`, `admin-users.routes.test.ts`, `env-and-logger.test.ts`.
- **Hạng mục chưa chạy:** `autocannon` (`[mở rộng]` trong đề bài §3.3) và kích hoạt thực tế `statement_timeout` trên Render PG17. Lưu ý PR `#82` bổ sung `AUTH_LOGIN_RATE_LIMIT_MAX` chỉ kích hoạt khi `NODE_ENV=test` để phục vụ Playwright E2E mà không làm yếu môi trường production.

### 2.7. Nhóm 7 — Bảo mật Server-to-Server (S2S) (`TV5 · Cường`)

#### So sánh 3 cơ chế xác thực liên dịch vụ đã triển khai & kiểm thử

| Hướng gọi | Cơ chế | Phòng chống giả mạo & phát lại | Phạm vi áp dụng |
| --- | --- | --- | --- |
| `api` → `payment` | **`X-API-Key`** (`crypto.timingSafeEqual`) | Từ chối header trùng/thiếu, khóa riêng từng môi trường, kết hợp `Idempotency-Key` | Gọi đồng bộ khởi tạo phiên thanh toán |
| `payment` → `api` (Webhook) | **`HMAC-SHA256`** trên **raw bytes** | Kiểm tra timestamp `±300s` (`maxAgeSeconds`), khớp `X-Event-Id` header với body, chống phát lại qua `replayStore` / `processed_webhook_events` | Callback kết quả thanh toán bất đồng bộ |
| `api` → `notification` | **`Ed25519` JWT (`EdDSA`)** | Bất đối xứng (private key chỉ ở `api`, public key ở `notification`), kiểm tra `iss`, `aud`, `scope: notification:send`, hạn `exp - iat <= 60s`, chặn chuyển tiếp token qua HTTP redirect | Gửi email xác thực, đặt lại MK, vé điện tử QR, hủy vé |

| Đầu vào kiểm thử | Kỳ vọng | Kết quả thực tế | Tệp & Ca kiểm thử (`it(...)`) |
| --- | --- | --- | --- |
| Thiếu/sai hoặc trùng nhiều header `X-API-Key` | Từ chối `401` (timing-safe) | `PASS` | `services/payment/tests/api-key.test.ts` (`3/3`), `payment-flow.test.ts` (`rejects session creation without the S2S API key`) |
| Sửa rawBody byte, sai chữ ký HMAC, timestamp quá `300s`, lệch `eventId` | Từ chối `401` và **không** ghi claim vào replay store | `PASS` | `services/api/tests/payment-webhook-and-clients.test.ts`, `bookings-webhook.routes.test.ts` (`661`, `687`), `services/payment/tests/hmac.test.ts` (`30/30`), `replay-store.test.ts` (`does not claim an event with an invalid signature or timestamp`) |
| Phát lại cùng `eventId` (tuần tự & đồng thời); vượt dung lượng `replayStore` | Chỉ xử lý 1 lần; webhook trùng được ack sạch không gửi email lặp | `PASS` | `services/api/tests/bookings-webhook.routes.test.ts` (`acknowledges duplicate webhook events...`), `services/payment/tests/replay-store.test.ts` (`9/9`) |
| Ed25519 JWT hết hạn, TTL `> 60s`, sai key, sửa payload, sai `alg`/`aud`/`scope`, hoặc HTTP redirect | Trả `401` / `403`; client không forward Bearer qua redirect | `PASS` | `services/api/tests/notification-client.test.ts` (`9/9`), `payment-webhook-and-clients.test.ts`, `services/notification/tests/service-auth.test.ts` (`34/34`), `send-notification.test.ts` (`54`) |

### 2.8. Nhóm 8 — Dữ liệu server → client & HTTP Headers (`TV3 · Phong` / đối chiếu `TV1 · Trường`, PR `#84`)

- **Kiểm soát kỹ thuật & kết quả đã xác minh:**
  - **DTO stripping & Mask PII**: `passwordHash`/`password_hash`, `tokenHash`, `guest_manage_token_hash` không xuất hiện trong API response (`auth-routes.test.ts`, `admin-users.routes.test.ts`, `bookings-webhook.routes.test.ts`, `bookings-webhook.db.test.ts`). Trang tra cứu công khai mask tên/email/SĐT và trả `ticketQrCode: null` khi thiếu quyền quản lý.
  - **Che lỗi nội bộ (`500`, `/health 503`)**: `errorHandler` chỉ trả `{ error: { code: "INTERNAL_SERVER_ERROR", message: "Internal server error" }, requestId }` (`app.test.ts`); `/health` trả `503` không lộ chuỗi DSN.
  - **Security Headers & `no-store`**: `helmet` gắn `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, HSTS, CSP riêng cho API / `/docs` / `/share`, `app.disable('x-powered-by')` (`app.test.ts`, `ssr-share.test.ts`); gắn `Cache-Control: no-store` cho `/auth`, `/users`, `/bookings`, `/tickets`, `/reports`, `/seat-holds`, `/seats`, `/attendees` và response `429`.
- **Hạng mục chưa chốt:** Cần chụp header phản hồi `curl -sI` trực tiếp từ URL Vercel + Render trên commit phát hành cuối (`S3-34`), và hoàn tất merge PR `#72` (`fix/guest-lookup`).

### 2.9. Nhóm 9 — Bí mật cấu hình & Thư viện (`TV5 · Cường`)

| Kiểm tra thực hiện (ngày `2026-12-27`, `0923ed4`) | Kết quả thực tế | Bằng chứng / Ghi chú |
| --- | --- | --- |
| `npm audit --audit-level=high --include=dev` | **Exit `0`** (`0` critical, `0` high, `0` moderate; **`1` low**) | Lỗ hổng `low` duy nhất: `minimatch 11.0.6 - 11.0.9` (`GHSA-3924-r96c-gp9w`) nằm trong `node_modules/@typescript-eslint/typescript-estree/node_modules/minimatch` (`devDependencies`, không đóng gói vào runtime hoặc SPA `dist/`) |
| Quét 9 mẫu bí mật trong `apps/web/dist` (`JWT_SECRET`, `INTERNAL_API_KEY`, `PAYMENT_WEBHOOK_SECRET`, `SERVICE_TOKEN_PRIVATE_KEY`, `DATABASE_URL`, `SMTP_PASSWORD`, `MAILTRAP_API_TOKEN`, `postgresql://`, `BEGIN PRIVATE KEY`) | **`0` kết quả trùng khớp** (`secretHits: 0`) | Đọc toàn bộ `.js`, `.css`, `.html`, `.json`, `.txt` trong `apps/web/dist` sau `npm run build` |
| Quét `zod-to-openapi`, `OpenAPIRegistry`, `extendZodWithOpenApi` trong `apps/web/dist` | **`0` kết quả trùng khớp** (`openapiHits: 0`) | Xác nhận `@ctbs/shared` không kéo spec builder vào SPA bundle |
| Kiểm tra lịch sử git đối với tệp `.env` / `.env.*` (trừ `.env.example`) | **`0` commit từng chứa `.env` bí mật** | `git log --all --full-history --stat -- "**/.env" ".env" ".env.*" ":(exclude).env.example"` rỗng; `.gitignore` chặn `.env` và `.env.*` |
| Log redaction (`pino`) & fail-fast biến môi trường | **PASS** (`env-and-logger.test.ts` ở cả `api` và `payment`) | Ẩn `*.password_hash`, `*.token_hash`, `authorization`, `cookie`, API key, DSN trong JSON log |
| Cấu hình CI cho kiểm thử DB & E2E | **Đang hoàn thiện qua PR `#82` & `#81`** | `.github/workflows/ci.yml` trên `0923ed4` mới chạy `5/9` DB test và `2` spec E2E; PR `#82` sửa chạy `9/9` DB test, PR `#81` gộp `L1–L5` |

---

## 3. Tổng hợp Kiểm thử Tự động (Mục 3.2) & Báo cáo Coverage `services/api`

### 3.1. Kiểm kê tệp kiểm thử trên `origin/main` (`0923ed4`) & E2E đang mở PR

| Workspace / Bộ test | Công cụ | Số tệp trên `0923ed4` | Ghi chú |
| --- | --- | ---: | --- |
| `apps/web` | Vitest + React Testing Library | **28** | Gồm `AdminTable`, `SeatMap`, `MovieSearch`, `LoginPage`, `UsersPage`, `ShowtimesPage`, `CheckInPage`, `AdminCatalogPages`, `AdminCinemasPage`, `MoviesPage`, `api-client`, `auth-session`, `auth-token-store`, helpers |
| `packages/shared` | Vitest | **5** | Zod schemas, contracts nội bộ, `openapi-generation` |
| `services/api` | Vitest + Supertest | **32** | **23** unit/route test + **9** file `*.db.test.ts` chạy với PostgreSQL 17 thật |
| `services/payment` | Vitest + Supertest | **8** | `api-key`, `hmac`, `replay-store`, `payment-flow`, `webhook-dispatcher`, `env-and-logger`, `health`, `db-config` |
| `services/notification` | Vitest + Supertest | **6** | `service-auth` (`Ed25519`), `qr`, `mail`, `send-notification`, `health`, `db-config` |
| Root `tests/` | Vitest | **2** | `request-id-propagation.test.ts`, `workspace-entrypoints.test.ts` |
| **Tổng cộng Vitest** | — | **81** | **789 tests** tổng cộng |
| Playwright E2E (`e2e/`) | Playwright + Docker Compose | **2** *(trên `0923ed4`)* | Trên `main`: `auth-registration.spec.ts` (L2), `movie-search.spec.ts`. Các luồng còn lại đang mở PR: L1 `e2e/admin-setup.spec.ts` (**PR `#87`**), L3/L4 `customer/guest` (**PR `#79`**), L5 `e2e/operations.spec.ts` (**PR `#77`**), tích hợp CI **PR `#81`** |

### 3.2. Kết quả chạy thực tế trên `0923ed4` (Node `v22.22.1`)

Nhóm thực hiện **hai** lượt đo kiểm chứng ngay trên `0923ed4`:
- **Run A (`env -u DATABASE_URL -u TEST_DATABASE_URL -u API_DATABASE_URL -u API_TEST_DATABASE_URL npm test`)** — mô phỏng chính xác job `Vitest` trong CI:
  - `Test Files`: **`72 passed | 9 skipped (81)`** *(0 failed, 0 lỗi `jsdom` trên Node `v22.22.1`)*
  - `Tests`: **`744 passed | 45 skipped (789)`** · Duration: **`18.47s`**
  - Coverage `services/api/src/**` (`v8`): Stmts **`81.13%`**, Branch **`73.09%`**, Funcs **`86.38%`**, Lines **`81.08%`** (đạt ngưỡng `>= 60%`).
- **Run B (PostgreSQL `17.12` cô lập `cinema-sec` → `cinema_api_test`, sau `migrate:latest` & `seed:run`)**:
  - Chạy riêng `9/9` tệp DB (`npx vitest run services/api/tests/*.db.test.ts --no-file-parallelism`): **`9 passed (9)`**, **`45 passed (45)`**, **`0 skipped`**, Duration **`12.64s`** (`admin-catalog.db.test.ts`: 4, `admin-users.db.test.ts`: 4, `auth.db.test.ts`: 2, `bookings-webhook.db.test.ts`: 3, `public-catalog.db.test.ts`: 6, `reports.db.test.ts`: 7, `seat-holds-showtime-ops.db.test.ts`: 6, `ssr-share.db.test.ts`: 6, `ticket-check-in.db.test.ts`: 7).
  - Chạy toàn bộ Vitest + `v8` coverage hợp nhất (`npx vitest run --coverage --no-file-parallelism`): **`81 passed (81)`**, **`789 passed (789)`**, **`0 skipped`**, **`0 failed`**, Duration **`59.26s`**.

#### Bảng độ bao phủ `v8` của `services/api/src/**` (Ngưỡng bắt buộc: `Lines >= 60%`)

| Phân khu (`services/api`) | Run A Stmts | Run A Lines | Run B (có PG17) Stmts | Run B (có PG17) Branch | Run B (có PG17) Funcs | Run B (có PG17) Lines |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **`All files`** | **81.13%** | **81.08%** | **88.89%** | **81.01%** | **96.18%** | **88.86%** |
| `src` (`app.ts`: 100%, `server.ts`: 4.16%) | 53.53% | 53.53% | 53.53% | 86.92% | 25.00% | 53.53% |
| `src/auth` (`repository.ts`: 5.78% → 81.05%) | 60.65% | 60.50% | 88.09% | 79.75% | 98.86% | 88.05% |
| `src/config` (`env.ts`) | 93.07% | 93.07% | 93.07% | 89.83% | 100.00% | 93.07% |
| `src/db` | 100.00% | 100.00% | 100.00% | 100.00% | 100.00% | 100.00% |
| `src/docs` (`openapi.ts`) | 92.85% | 92.85% | 92.85% | 90.47% | 100.00% | 92.85% |
| `src/lib` (`security.ts`: 100%) | 93.41% | 93.75% | 93.55% | 88.97% | 97.05% | 93.75% |
| `src/middlewares` (`authorize.ts`: 100%) | 88.03% | 88.03% | 88.03% | 86.84% | 100.00% | 88.03% |
| `src/repositories` (`seat-holds-showtimes`: 40.99% → 80.12%) | 71.56% | 71.14% | 82.93% | 69.67% | 98.79% | 82.62% |
| `src/routes` | 96.57% | 96.57% | 96.93% | 84.37% | 94.73% | 96.93% |
| `src/ssr` | 94.28% | 94.81% | 94.28% | 80.64% | 100.00% | 94.81% |

### 3.3. Dung lượng Bundle tải ban đầu (`apps/web/dist`, `npm run build`)

| Tài nguyên `initial entry` tham chiếu bởi `index.html` | Raw (Bytes) | Raw (KB) | Gzip level 9 (Bytes) | Gzip level 9 (KB) | Ngưỡng mục tiêu |
| --- | ---: | ---: | ---: | ---: | --- |
| `/assets/index-DS5uQ8xc.js` | 562.705 | 549,52 | 169.682 | 165,71 | — |
| `/assets/rolldown-runtime-BLXQ4ufn.js` | 779 | 0,76 | 450 | 0,44 | — |
| `/assets/index-CwAGLVTY.css` | 62.737 | 61,27 | 11.527 | 11,26 | — |
| **Tổng initial entry (`index.html`)** | **626.221** | **611,54** | **181.659** | **177,40** | **`<= 250 KB` (Đạt)** |

*(Chunk `assets/common-BOHv7Gu4.js` `262.68 kB` / `59.76 kB gzip` và các page chunk khác được tách lazy theo route; không tải ở entry ban đầu.)*

---

## 4. Danh mục Lỗi còn mở & Hạng mục Chờ hoàn tất trước Đóng băng (`Mốc 3/4`)

| Mức độ | Hạng mục / Mã tham chiếu | Mô tả lỗi còn mở hoặc phần chưa chạy | Người xử lý / Tình trạng |
| :---: | --- | --- | --- |
| **Cao** | **Quyết định A4 — PR `#83`** | Trên `origin/main` (`0923ed4`), `staff` vẫn có quyền xem `GET /api/v1/bookings` của rạp. PR `#83` (`fix/staff-bookings-rbac`, `0877049`) đã sửa và được approve, cần merge vào `main` | TV1 (Trường) / Chờ merge `#83` |
| **Cao** | **CI 9/9 DB Tests & Login Rate Limit — PR `#82`** | `.github/workflows/ci.yml` trên `0923ed4` mới chạy `5/9` DB test; PR `#82` bật đủ `9/9` DB test và thêm `AUTH_LOGIN_RATE_LIMIT_MAX` chỉ hiệu lực khi `NODE_ENV=test` | TV1 (Trường) / Chờ merge `#82` |
| **Cao** | **Full Playwright E2E `L1–L5` — PR `#87`, `#79`, `#77`, `#81`** | Cần merge lần lượt `L5` (`#77`), `L3/L4` (`#79`), `L1` (`#87`) và hợp nhất CI artifact/coverage tại `#81` (gồm che JSON key/header/DSN trong log artifact) | TV4 (Tuấn), TV1 (Trường), TV5 (Cường) |
| **Cao** | **Issue `#66`, Issue `#68`, PR `#72`** | `#66`: F5 trang thanh toán quay về bước chọn ghế bị chính mình giữ; `#68`: đăng xuất ở khu vực quản trị bị treo; `#72`: sửa `fix/guest-lookup` chờ merge | TV2 (Vân) |
| **Trung bình** | **Cloud Verification `S3-32` & `S3-34`** | Chưa chụp header `curl -sI` HTTPS/HSTS/CORS/Cookie thực tế trên URL Vercel & Render bản release cuối, chưa đối chiếu báo cáo CSR vs SSR & WCAG cuối | TV2 (Vân `S3-32`), TV5 (Cường `S3-34`) |
| **Thấp** | **`minimatch` dev-only (`GHSA-3924-r96c-gp9w`)** | `npm audit` ghi nhận `1 low` trong `@typescript-eslint/typescript-estree` (`devDependencies`), không ảnh hưởng production runtime hay SPA `dist/` | Tự động sạch khi nâng ESLint toolchain |
| **Thấp** | **`/attendees` PII & `autocannon` (`[mở rộng]`)** | Có thể cân nhắc che thêm `customerEmail`, `customerPhone` trong `/attendees` sau nghiệm thu; bài test tải `autocannon` & kiểm `statement_timeout` trên cloud nằm ngoài chạy tự động hiện tại | Tùy chọn / Mở rộng |

---

## 5. Gói Số liệu Bàn giao cho TV1 Trường (`S3-36` — Báo cáo PDF cuối kỳ)

Bảng tổng hợp dưới đây nối trực tiếp kết quả **hiệu năng CSDL (`S3-30`, [PR #88](https://github.com/MoTruong/cinema-ticket-booking-system/pull/88))**, **kiểm thử & độ bao phủ (`S3-33`)** và **bảo mật 9 nhóm (`S3-33` + [PR #84](https://github.com/MoTruong/cinema-ticket-booking-system/pull/84))** để TV1 cập nhật vào Mục 6 của `docs/final-report-draft.md` ([PR #85](https://github.com/MoTruong/cinema-ticket-booking-system/pull/85)):

| Hạng mục cho Mục 6 Báo cáo PDF | Số liệu đã kiểm chứng trực tiếp | Nguồn chi tiết trong repo |
| --- | --- | --- |
| **Chỉ mục & Dữ liệu mẫu (`S3-30`)** | **70** chỉ mục thuộc `public` schema trên PostgreSQL `17.12`; nạp bổ sung **80** đơn đặt, **202** vé ghế, **45** combo, **16** giữ ghế (`12` hoạt động + `4` hết hạn) trên `cinema_api_test` | `docs/performance.md`, [`docs/database-erd.md`](database-erd.md) ([PR #88](https://github.com/MoTruong/cinema-ticket-booking-system/pull/88), commit `870ac5e`) |
| **Hiệu năng API 10 lần đo (`S3-30`)** | **13/13** kịch bản đạt mục tiêu: Sơ đồ ghế trung vị **`5,07 ms`** / max **`7,53 ms`** (`< 100 ms`); Lịch chiếu `5,48–5,60 ms` / max `8,12 ms`; Báo cáo doanh thu & lấp đầy `3,73–4,99 ms` / max `5,70 ms`; Danh sách đặt chỗ (`S3-16`) `5,31–5,93 ms` / max `7,65 ms`; Tìm kiếm phim `2,26–5,24 ms` (`< 200 ms`) | `docs/performance.md` §4 ([PR #88](https://github.com/MoTruong/cinema-ticket-booking-system/pull/88)) |
| **`EXPLAIN (ANALYZE, BUFFERS)` & N+1 (`S3-30`)** | Xác thực `log_statement = 'all'`: **`0` truy vấn N+1 trên toàn bộ đường đọc** (`1–5` SQL `O(1)`); ghế dùng `Bitmap Index Scan on uq_seats_screen_grid` ở mặc định và `idx_seat_holds_showtime_expires`, `uq_booking_seats_active` ở `enable_seqscan = off`; đề xuất `3` chỉ mục khi tăng trưởng | `docs/performance.md` §5–7 ([PR #88](https://github.com/MoTruong/cinema-ticket-booking-system/pull/88)) |
| **Kiểm thử tự động (`S3-33`)** | Baseline không DB (`0923ed4`): `72 passed \| 9 skipped (81)` files, `744 passed \| 45 skipped (789)` tests. **Có PG17 (`9/9` DB suites)**: **`81 passed (81)` files, `789 passed (789)` tests (`0 skipped`, `0 failed`)** | `docs/security-testing-matrix.md` §3 (PR hiện tại) |
| **Độ bao phủ `services/api/src/**` (`>= 60%`)** | Baseline không DB: **Lines `81.08%`** (Stmts `81.13%`, Branch `73.09%`, Funcs `86.38%`). **Hợp nhất kèm PG17**: **Lines `88.86%`** (Stmts `88.89%`, Branch `81.01%`, Funcs `96.18%`) | `docs/security-testing-matrix.md` §3.2 (PR hiện tại) |
| **Bundle, Audit & Secrets (`S3-33`)** | Initial entry SPA: **`177,40 KB` gzip** (`<= 250 KB`); `npm audit`: **`0` high/critical (`1 low` dev-only)**; quét bí mật `apps/web/dist` & git history: **`0` match** | `docs/security-testing-matrix.md` §2.9, §3.3 (PR hiện tại) |
