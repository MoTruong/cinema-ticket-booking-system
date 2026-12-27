# Đặc tả Kiến trúc Xác thực (Auth) & Phân quyền (RBAC) — Cinema Ticket Booking System

> **Nhánh**: `feat/auth-rbac-architecture`  
> **Dịch vụ sở hữu**: `@ctbs/api` (`services/api`, CSDL cô lập `cinema_api`)  
> **Tham chiếu**: `AGENT.md` (Mục 4 & 5), `docs/database-erd.md` (Nhóm 2: `users`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`)

---

## 1. Kiến trúc tổng thể Auth & RBAC

Theo ràng buộc SOA và bảo mật của dự án:

- **Cô lập dữ liệu xác thực**: Toàn bộ dữ liệu danh tính và phiên đăng nhập (`users`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`) thuộc quyền sở hữu duy nhất của dịch vụ lõi `@ctbs/api` trên CSDL `cinema_api`. SPA (`apps/web`), `@ctbs/payment` và `@ctbs/notification` **không** truy cập các bảng này trực tiếp.
- **Mô hình Dual-Token (Access Token in-memory + Refresh Token Cookie)**:
  - **Access Token (JWT, TTL ≤ 15 phút)**: Client (`apps/web`) chỉ lưu trong bộ nhớ RAM (in-memory state / React Context), **tuyệt đối không** lưu vào `localStorage` hay `sessionStorage` để giảm thiểu rủi ro đánh cắp token qua XSS. Mọi request API cần xác thực gửi qua header `Authorization: Bearer <accessToken>`.
  - **Refresh Token (Opaque Token, lưu hash trong CSDL)**: Phát hành qua cookie `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api/v1/auth`. JS phía trình duyệt không thể đọc được cookie này.
- **Khách vãng lai (`guest`)**: Không có bản ghi trong `users` và không đăng nhập. Đặt vé và tra cứu vé dựa trên `hold_token` (giữ ghế) và cặp `booking_code` + `guest_manage_token` (lưu dạng `guest_manage_token_hash` SHA-256 trong `bookings`).

---

## 2. Cơ chế Access Token (JWT 15 phút)

### 2.1. Thông số kỹ thuật & Thư viện

- **Thư viện**: `jose` (ESM chuẩn Node.js 22, không tự cài đặt thuật toán ký/xác minh thủ công).
- **Thuật toán ký (Algorithm Whitelist)**: Chỉ cho phép **`HS256`** (`ALLOWED_JWT_ALGORITHMS = ['HS256']`).
  - Mọi token dùng thuật toán khác (bao gồm `alg: none`, `HS384`, `HS512`, `RS256`, ...) đều bị từ chối ngay từ bước kiểm tra Protected Header với mã lỗi `401 Unauthorized`.
- **Khóa ký (`JWT_SECRET`)**:
  - Đọc từ biến môi trường `JWT_SECRET`, kiểm tra fail-fast khi khởi động dịch vụ.
  - Độ dài bắt buộc **≥ 32 byte UTF-8** (`Buffer.byteLength(JWT_SECRET, 'utf8') >= 32`).
  - Không ghi log hoặc đưa `JWT_SECRET` vào thông báo lỗi / biến `VITE_*`.
- **Thời hạn (`JWT_ACCESS_TTL_SECONDS`)**:
  - Mặc định **`900` giây (15 phút)**.
  - Hệ thống áp đặt trần cứng `<= 900` giây khi nạp cấu hình (`loadAuthConfig`), ngăn chặn cấu hình nhầm thời hạn dài hơn 15 phút.

### 2.2. Cấu trúc Claims bắt buộc

| Claim | Kiểu dữ liệu | Ý nghĩa & Ràng buộc |
| --- | --- | --- |
| `sub` | `string` (UUID) | Khóa chính `users.id` của người dùng đã xác thực. |
| `role` | `'customer' \| 'staff' \| 'manager' \| 'admin'` | Vai trò hệ thống của người dùng (khớp `chk_users_role`). |
| `cinemaId` | `string \| null` | ID cụm rạp được gán. Bắt buộc khác `null` với `staff`/`manager`; bắt buộc là `null` với `customer`/`admin` (khớp `chk_users_role_cinema_scope`). |
| `iss` | `string` | Issuer khớp `JWT_ISSUER` (ví dụ: `cinema-ticket-booking-system`). |
| `aud` | `string` | Audience khớp `JWT_AUDIENCE` (ví dụ: `cinema-ticket-booking-web`). |
| `iat` | `number` | Thời điểm phát hành (Unix seconds). |
| `exp` | `number` | Thời điểm hết hạn (`iat + JWT_ACCESS_TTL_SECONDS`, tối đa `+900s`). |
| `jti` | `string` (UUID) | Định danh duy nhất cho mỗi Access Token phục vụ truy vết log. |

### 2.3. Quy tắc xác minh (`verifyAccessToken`)

1. Tách token từ header `Authorization` theo định dạng `Bearer <token>` (từ chối thiếu token, sai scheme hoặc có khoảng trắng dư).
2. Giải mã Protected Header bằng `decodeProtectedHeader(token)` và kiểm tra `alg === 'HS256'` (từ chối `alg: none` và mọi thuật toán ngoài whitelist).
3. Gọi `jwtVerify(token, jwtSecret, { algorithms: ['HS256'], issuer, audience })` để xác minh chữ ký HMAC-SHA256, `iss`, `aud` và `exp`.
4. Kiểm tra chặt chẽ các claims sau giải mã:
   - `sub` và `jti` là chuỗi không rỗng.
   - `role` thuộc `AUTHENTICATED_ROLES`.
   - `cinemaId` là `string | null` và thỏa mãn bất biến `isValidRoleCinemaScope(role, cinemaId)`.
5. **Xử lý lỗi đồng nhất**: Mọi lỗi xác minh (chữ ký sai, payload bị sửa, sai `iss`/`aud`, sai thuật toán, token hỏng định dạng, sai bất biến role/cinema) trả `401` với mã `AUTH_INVALID_TOKEN`; token quá hạn trả `401` với mã `AUTH_TOKEN_EXPIRED` — **không** tiết lộ chi tiết kỹ thuật hay stack trace ra client.

---

## 3. Refresh Token, Rotation & Reuse Detection

### 3.1. Sinh, Băm & Thuộc tính Cookie

- **Token thô (Opaque Token)**: Sinh ngẫu nhiên bằng `crypto.randomBytes(32).toString('base64url')` (256-bit entropy).
- **Lưu trữ CSDL (`cinema_api.refresh_tokens`)**: Chỉ lưu **SHA-256 hex digest** dài 64 ký tự vào cột `token_hash` (`UNIQUE`). Không bao giờ lưu token gốc trong CSDL hoặc log.
- **Thuộc tính Cookie bắt buộc**:
  - `HttpOnly: true` — chặn hoàn toàn truy cập qua `document.cookie`.
  - `Secure: true` — **bắt buộc** khi `NODE_ENV=production` (cấu hình fail-fast nếu bị tắt ở production; môi trường dev/test HTTP cục bộ cấu hình qua `AUTH_COOKIE_SECURE`).
  - `SameSite` (`AUTH_COOKIE_SAME_SITE`, mặc định `'strict'`): hỗ trợ `'strict' | 'lax' | 'none'`; cấu hình `'none'` bắt buộc đi kèm `AUTH_COOKIE_SECURE=true` (fail-fast nếu vi phạm). Khi triển khai cloud dùng Vercel Same-Site Proxy (Option A) giữ nguyên `'strict'` để chặn triệt để gửi cookie cross-site.
  - `Path: '/api/v1/auth'` — giới hạn cookie chỉ được gửi tới các endpoint auth (`/refresh`, `/logout`), không gửi kèm các API nghiệp vụ khác.
  - `Max-Age`: tương ứng `REFRESH_TOKEN_TTL_DAYS` (mặc định `7` ngày = `604.800.000 ms`).

### 3.2. Luồng Xoay vòng (Rotation) & Phát hiện Tái sử dụng (Reuse Detection)

Mỗi lần đăng nhập tạo một `family_id` (`UUID`) mới. Khi gọi `POST /api/v1/auth/refresh`:

```mermaid
sequenceDiagram
    autonumber
    participant Client as SPA Client
    participant API as "@ctbs/api (/auth/refresh)"
    participant DB as "PostgreSQL (refresh_tokens)"

    Client->>API: POST /api/v1/auth/refresh (Cookie + Origin header)
    API->>API: Verify Origin against CORS_ORIGIN (403 if invalid)
    API->>API: SHA-256(rawToken) -> token_hash
    API->>DB: BEGIN TRANSACTION
    API->>DB: SELECT * FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE

    alt Token not found or expires_at <= NOW()
        API->>DB: ROLLBACK
        API-->>Client: 401 AUTH_INVALID_TOKEN (Clear Cookie)
    else revoked_at IS NOT NULL (REUSE DETECTED)
        API->>DB: UPDATE refresh_tokens SET revoked_at = NOW(), revoked_reason = 'reuse_detected' WHERE family_id = $1 AND revoked_at IS NULL
        API->>DB: COMMIT
        API-->>Client: 401 AUTH_REFRESH_REUSE_DETECTED (Clear Cookie)
    else Active token (revoked_at IS NULL and expires_at > NOW())
        API->>DB: INSERT new refresh_tokens (same family_id, new token_hash) -> new_id
        API->>DB: UPDATE old token SET revoked_at = NOW(), revoked_reason = 'rotated', replaced_by_token_id = new_id WHERE id = $1 AND revoked_at IS NULL
        alt 0 rows updated (Concurrent TOCTOU replay)
            API->>DB: UPDATE refresh_tokens SET revoked_at = NOW(), revoked_reason = 'reuse_detected' WHERE family_id = $1 AND revoked_at IS NULL
            API->>DB: COMMIT
            API-->>Client: 401 AUTH_REFRESH_REUSE_DETECTED (Clear Cookie)
        else 1 row updated
            API->>DB: COMMIT
            API->>API: Sign new 15m JWT Access Token
            API-->>Client: 200 OK { accessToken } + Set-Cookie (new Refresh Token)
        end
    end
```

- **Chống Race Condition (TOCTOU)**: Khi cài đặt `RefreshTokenStore` trên Knex (`withTransaction`), thao tác đọc (`SELECT ... FOR UPDATE`) và xoay vòng (`UPDATE ... WHERE id = $1 AND revoked_at IS NULL`) bắt buộc nằm trong cùng một transaction. Nếu câu `UPDATE` trả về `0` dòng (do hai request dùng cùng một refresh token đến đồng thời), store trả `{ status: 'already_revoked' }` để hệ thống thu hồi toàn bộ `family_id` với `revoked_reason = 'reuse_detected'`, commit việc thu hồi và trả `401`.

### 3.3. Các sự kiện thu hồi bắt buộc (`revoked_reason`)

Khớp với ràng buộc `chk_refresh_tokens_revoked_reason` trong migration `202612010002_init_users_and_auth.js`:

| Giá trị `revoked_reason` | Ngữ cảnh kích hoạt | Phạm vi thu hồi |
| --- | --- | --- |
| `rotated` | Đổi refresh token mới thành công tại `/auth/refresh`. | Chỉ token cũ (gán `replaced_by_token_id`). |
| `reuse_detected` | Phát hiện sử dụng lại refresh token đã bị thu hồi trước đó. | **Toàn bộ** các token còn hiệu lực trong cùng `family_id`. |
| `logout` | Người dùng đăng xuất tại `/auth/logout`. | Token hiện tại (hoặc toàn bộ phiên của user nếu chọn đăng xuất tất cả). |
| `password_changed` | Người dùng đổi mật khẩu hoặc đặt lại mật khẩu thành công. | **Toàn bộ** refresh token đang hoạt động của `user_id`. |
| `account_locked` | Quản trị viên khóa tài khoản (`is_active = false`, `locked_at`). | **Toàn bộ** refresh token đang hoạt động của `user_id`. |

---

## 4. Chống CSRF, CORS, Rate Limit & HTTP Headers

- **Chống CSRF**:
  - Các API nghiệp vụ xác thực bằng header `Authorization: Bearer <token>` (trình duyệt không tự đính kèm header này), do đó miễn nhiễm CSRF truyền thống.
  - Các endpoint sử dụng cookie (`/api/v1/auth/refresh`, `/api/v1/auth/logout`) bắt buộc đi qua middleware `verifyCookieOrigin`: kiểm tra header `Origin` khớp chính xác với danh sách trong `CORS_ORIGIN`. Thiếu `Origin` hoặc sai origin → trả ngay **`403 Forbidden` (`AUTH_CSRF_ORIGIN_FORBIDDEN`)**.
- **CORS nghiêm ngặt**:
  - Chỉ cho phép danh sách origin cụ thể từ `CORS_ORIGIN` (tách bằng dấu phẩy).
  - **Cấm tuyệt đối** cấu hình `CORS_ORIGIN=*` khi bật `credentials: true` (kiểm tra fail-fast trong `loadAuthConfig`).
- **Headers & Chống lộ dữ liệu**:
  - Mọi response đi qua xác thực hoặc chứa dữ liệu cá nhân/auth bắt buộc gắn header `Cache-Control: no-store`.
  - Kết hợp `helmet` (CSP, HSTS, `X-Content-Type-Options: nosniff`), tắt `X-Powered-By`, giới hạn kích thước request body (`413 Payload Too Large`).
  - DTO output lọc bỏ tuyệt đối các cột nhạy cảm: `password_hash`, `token_hash`, `guest_manage_token_hash`.
  - Mọi lỗi hệ thống (`500`) chỉ trả thông điệp chung cùng `requestId`, không bao giờ trả stack trace hoặc câu lỗi PostgreSQL ra client.
- **Rate Limit (chống brute-force & DoS)**:
  - Áp dụng `express-rate-limit` toàn cục và siết chặt theo route nhạy cảm: đăng nhập (`/auth/login`), quên mật khẩu (`/auth/forgot-password`), làm mới phiên (`/auth/refresh`), tra cứu vé (`/bookings/lookup`), giữ ghế (`/seat-holds`), soát vé (`/tickets/check-in`) → vượt ngưỡng trả `429 Too Many Requests`.

---

## 5. Ma trận Phân quyền RBAC (5 vai trò), `scopeToCinema` & Chống IDOR

### 5.1. Ma trận quyền hạn theo 5 vai trò

| Vai trò | `cinema_id` trong token | Phạm vi nghiệp vụ được phép |
| --- | --- | --- |
| `guest` | Không có token | Xem phim/lịch chiếu, tìm kiếm, giữ ghế (`hold_token`), đặt vé không tài khoản, tra cứu & hủy vé bằng `booking_code` + `guest_manage_token`. |
| `customer` | `null` | Mọi quyền của `guest` + quản lý hồ sơ cá nhân, đổi mật khẩu, xem lịch sử đặt vé của chính mình, hủy vé thuộc sở hữu của mình. |
| `staff` | `UUID` (bắt buộc) | Soát vé (check-in QR) và xem danh sách khán giả các suất chiếu thuộc đúng cụm rạp `req.auth.cinemaId`. *(Quyết định A4 — Phương án 1 tại PR `#83` đang chờ merge: siết `GET /api/v1/bookings` để `staff` chỉ xem đơn của chính mình; trên `origin/main` `0923ed4` quyền đọc đơn của `staff` vẫn đang mở theo rạp.)* |
| `manager` | `UUID` (bắt buộc) | Quyền của `staff` + CRUD/mở bán/cập nhật trạng thái suất chiếu, xem đơn đặt chỗ và báo cáo doanh thu/lấp đầy thuộc đúng cụm rạp `req.auth.cinemaId`. |
| `admin` | `null` | Toàn quyền hệ thống trên mọi cụm rạp: quản lý `cinemas`, `screens`, `seats`, `genres`, `movies`, `pricing_rules`, `holidays`, `concession_items`, `showtimes`, `bookings`, `users` (khóa/mở khóa, gán role/cinema) và báo cáo toàn chuỗi. |

### 5.2. Thứ tự chuỗi Middleware trên Express 5

Mọi route cần bảo vệ bắt buộc khai báo rõ ràng theo thứ tự:

```text
Request
  │
  ▼
[1] authenticate (hoặc optionalAuthenticate cho route guest/customer dùng chung)
  │  └─ Xác minh JWT HS256 (15m), kiểm tra iss/aud/exp/sub/role/cinemaId
  │  └─ Gán req.auth + set Cache-Control: no-store
  │  └─ Lỗi -> 401 Unauthorized
  ▼
[2] authorize(...allowedRoles)
  │  └─ Kiểm tra req.auth.role ∈ allowedRoles
  │  └─ Không hợp lệ -> 403 Forbidden (AUTH_FORBIDDEN_ROLE)
  ▼
[3] scopeToCinema(options)  [cho các route quản trị/vận hành theo rạp]
  │  └─ admin: cho qua, req.scopedCinemaId = targetCinemaId (hoặc null nếu xem toàn chuỗi)
  │  └─ staff / manager: đối chiếu targetCinemaId (params/query/body/resolver) === req.auth.cinemaId
  │     ├─ Khác rạp hoặc xung đột nguồn -> 403 Forbidden (AUTH_CINEMA_SCOPE_FORBIDDEN)
  │     └─ Hợp lệ / route danh sách không truyền cinemaId -> gán req.scopedCinemaId = req.auth.cinemaId
  │  └─ vai trò khác (VD: customer) -> 403 Forbidden (fail-closed)
  ▼
[4] Controller / Service Layer (Kiểm tra quyền sở hữu tài nguyên & truy vấn Knex)
```

### 5.3. Quy tắc chống IDOR (Insecure Direct Object Reference)

1. **Không chỉ ẩn nút trên UI**: Mọi kiểm tra `authorize` và `scopeToCinema` thực hiện bắt buộc ở server.
2. **Bảo vệ tài nguyên của `customer`**: Khi `customer` truy cập/hủy đơn đặt chỗ hoặc xem chi tiết vé (`GET /bookings/:id`, `POST /bookings/:id/cancel`), truy vấn luôn lọc thêm điều kiện `WHERE user_id = req.auth.userId`. Nếu không tìm thấy hoặc thuộc về `user_id` khác → trả **`404 Not Found`** (không trả `403` để tránh lộ sự tồn tại của mã đơn người khác).
3. **Bảo vệ đơn của `guest`**: Endpoint tra cứu công khai chỉ trả thông tin đã che (mask tên, email, số điện thoại). Thao tác hủy vé của `guest` bắt buộc đối chiếu `booking_code` cùng hash của `guest_manage_token` (`guest_manage_token_hash`) bằng so sánh an toàn thời gian (`crypto.timingSafeEqual`).
4. **Bảo vệ theo cụm rạp (`staff`/`manager`)**:
   - Với endpoint thao tác trên tài nguyên con (suất chiếu `showtimeId`, soát vé `ticketQrCode`), `scopeToCinema({ resolveCinemaId })` hoặc dịch vụ truy vấn trực tiếp `cinema_id` của bản ghi đích từ CSDL trước khi cho phép thực thi; nếu khác `req.auth.cinemaId` trả `403` (hoặc `404` tùy ngữ cảnh tài nguyên).
   - Truy vấn DB luôn dùng Composite FK ở mức PostgreSQL (`showtimes(screen_id, cinema_id)`, `bookings(showtime_id, cinema_id)`) để đảm bảo dữ liệu không thể lệch rạp.

---

## 6. Biến môi trường Auth & Fail-fast Validation

Mọi biến môi trường được kiểm chứng ngay khi khởi động dịch vụ (`loadAuthConfig`), fail-fast nếu thiếu hoặc sai định dạng:

| Biến môi trường | Bắt buộc | Mặc định (Dev/Test) | Ràng buộc kiểm chứng |
| --- | --- | --- | --- |
| `JWT_SECRET` | **Có** | Không có mặc định | Chuỗi ≥ 32 byte UTF-8; không được rỗng. |
| `JWT_ISSUER` | **Có** | Không có mặc định | Chuỗi khác rỗng (VD: `cinema-ticket-booking-system`). |
| `JWT_AUDIENCE` | **Có** | Không có mặc định | Chuỗi khác rỗng (VD: `cinema-ticket-booking-web`). |
| `JWT_ACCESS_TTL_SECONDS` | Không | `900` | Số nguyên dương `1..900` (tối đa 15 phút). |
| `REFRESH_TOKEN_TTL_DAYS` | Không | `7` | Số nguyên dương (`>= 1`). |
| `AUTH_COOKIE_NAME` | Không | `ctbs_refresh_token` | Chuỗi khác rỗng, không chứa ký tự phân tách cookie. |
| `AUTH_COOKIE_PATH` | Không | `/api/v1/auth` | Bắt đầu bằng `/`. |
| `AUTH_COOKIE_SECURE` | Production: **Có** | `false` (chỉ dev/test) | Boolean (`true`/`false`); ở `NODE_ENV=production` bắt buộc `true`. |
| `AUTH_COOKIE_SAME_SITE` | Không | `'strict'` | `'strict' \| 'lax' \| 'none'`; `'none'` bắt buộc kèm `AUTH_COOKIE_SECURE=true` (khuyến nghị `'strict'` với Vercel Same-Site Proxy). |
| `CORS_ORIGIN` | Production: **Có** | `http://localhost:5173` | Danh sách URL hợp lệ phân cách bởi `,`; **cấm `*`**. |

---

## 7. Danh sách kiểm thử bảo mật bắt buộc

Bảng chi tiết 9 nhóm bảo mật, đầu vào, kỳ vọng, kết quả thực tế và độ bao phủ hợp nhất được tổng hợp tại [`docs/security-testing-matrix.md`](security-testing-matrix.md) (`S3-33`).

| Hạng mục kiểm thử | Kịch bản & Kết quả kỳ vọng | Nơi cài đặt |
| --- | --- | --- |
| Cấu hình Auth fail-fast | Thiếu `JWT_SECRET`, `JWT_SECRET < 32 bytes`, `JWT_ACCESS_TTL_SECONDS > 900`, `CORS_ORIGIN=*`, `AUTH_COOKIE_SECURE=false` ở production, `SameSite=none` khi tắt `Secure` → ném lỗi ngay khi boot (không lộ secret). | `services/api/tests/auth-jwt.test.ts` |
| Xác minh JWT (`HS256`, 15m) | Token hợp lệ trả đúng `AuthPrincipal` (`exp - iat <= 900`); token `alg: none`, `HS512`, sửa payload, sai chữ ký, sai `iss`/`aud`, hết hạn, hoặc sai cặp `role`/`cinemaId` → `401`. | `services/api/tests/auth-jwt.test.ts` |
| Refresh Token Rotation & Reuse | Lưu SHA-256 hex; xoay vòng tạo token mới cùng `family_id` và đánh dấu token cũ `rotated`; phát hiện reuse → thu hồi cả `family_id` với `reuse_detected` và trả `401`; chạy thực tế với PostgreSQL row lock chống TOCTOU. | `services/api/tests/auth-jwt.test.ts`, `services/api/tests/auth.db.test.ts` |
| Thuộc tính Cookie & In-memory SPA | Cookie có `httpOnly: true`, `sameSite`, `path: '/api/v1/auth'`, `secure: true` (prod); SPA lưu `accessToken` thuần trong RAM (`localStorage`/`sessionStorage` không chạm tới) và silent refresh single-flight. | `services/api/tests/auth-jwt.test.ts`, `apps/web/src/lib/auth-token-store.test.ts`, `apps/web/tests/auth-session.test.ts`, `apps/web/tests/api-client.test.ts` |
| Middleware `authenticate` & `authorize` | Thiếu/sai Bearer token → `401`; `customer` gọi route `['manager', 'admin']` → `403`; response thành công có `Cache-Control: no-store`. | `services/api/tests/auth-middlewares.test.ts` |
| Middleware `scopeToCinema` | `manager`/`staff` rạp A thao tác rạp B (qua `params`, `query`, `body` hoặc `resolveCinemaId`) → `403`; route danh sách tự ép `req.scopedCinemaId = req.auth.cinemaId`; `admin` truy cập đa rạp thành công. | `services/api/tests/auth-middlewares.test.ts` |
| Bảo vệ CSRF trên route cookie | `verifyCookieOrigin` từ chối request thiếu `Origin` hoặc `Origin` không nằm trong `CORS_ORIGIN` → `403`. | `services/api/tests/auth-middlewares.test.ts`, `services/api/tests/auth-routes.test.ts` |
| Tích hợp DB Auth, RBAC, IDOR, Check-in & Rate limit | Supertest trên `cinema_api_test` (PostgreSQL 17): đăng ký/xác thực/đăng nhập/đổi MK/khóa TK, `admin-users`, `customer` xem đơn người khác → `404` anti-IDOR, soát vé 1 lần (`200`/`409`/`422`/`403`), rate limit → `429`. | `services/api/tests/auth-routes.test.ts`, `auth.db.test.ts`, `admin-users.*.test.ts`, `bookings-webhook.*.test.ts`, `ticket-check-in.*.test.ts` |
