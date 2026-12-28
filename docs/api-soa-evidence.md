# Bằng chứng Rà soát API, OpenAPI 3.1 & Kiến trúc SOA (`S3-27`)

Tài liệu này tổng hợp kết quả đối chiếu mã nguồn thực tế, đặc tả **OpenAPI 3.1**, **README module**, **ERD**, luồng webhook thanh toán và 3 cơ chế xác thực liên dịch vụ (Server-to-Server) của hệ thống **Aura Cinema — Cinema Ticket Booking System** tại nhánh `docs/api-evidence` (đồng bộ với `main` tại commit `5888491`, sau khi merge PR #52, #56, #57, #58, #59, #61, #62, #63, #70, #73).

> **Nguyên tắc trung thực**: Mọi đường dẫn chưa triển khai, đặc tả chưa đồng bộ hoặc PR chưa merge đều được đánh dấu rõ ràng ở bảng đối chiếu và mục [6. Hạng mục còn mở trước Mốc 3](#6-hạng-mục-còn-mở-trước-mốc-3). Toàn bộ ví dụ JSON đều dùng dữ liệu tổng hợp/đã che (`<REDACTED_*>`, UUID giả lập, `example.com`), **không chứa** secret, token thật hoặc PII thật.

---

## 1. Tổng quan Kiến trúc SOA & Cô lập dữ liệu

```mermaid
flowchart LR
  SPA["apps/web\nReact 19 SPA (CSR)\nVite + TanStack Query"]
  API["services/api (@ctbs/api)\nExpress 5 · Port 3000\nCore API + SSR /share + /docs"]
  PAY["services/payment (@ctbs/payment)\nExpress 5 · Port 3001\nMock Gateway + Webhook Outbox"]
  NOTI["services/notification (@ctbs/notification)\nExpress 5 · Port 3002\nEmail Templates + QR PNG"]
  SMTP["Mailpit / SMTP / Mailtrap Sandbox\n(SMTP 1025 / HTTPS 443)"]

  DB_API[("PostgreSQL 17\ncinema_api (19 bảng)")]
  DB_PAY[("PostgreSQL 17\ncinema_payment (2 bảng)")]
  DB_NOTI[("PostgreSQL 17\ncinema_notification (1 bảng)")]

  SPA -- "REST JSON + Bearer JWT\nHttpOnly Refresh Cookie" --> API
  SPA -- "POST /payments/sessions/:id/checkout\nBearer checkoutToken" --> PAY

  API -- "POST/GET /payments/sessions\nX-API-Key + Idempotency-Key" --> PAY
  PAY -- "POST /api/v1/internal/webhooks/payment\nHMAC-SHA256 + Timestamp + Event ID" --> API
  API -- "POST /api/v1/notifications/send\nEd25519 JWT (<= 60s)" --> NOTI
  NOTI -- "SMTP / Mailtrap HTTPS (443)" --> SMTP

  API --> DB_API
  PAY --> DB_PAY
  NOTI --> DB_NOTI
```

Các ràng buộc kiến trúc cứng đã kiểm chứng trong mã nguồn:

- **Cô lập dữ liệu theo dịch vụ**: 3 CSDL PostgreSQL riêng biệt (`cinema_api`, `cinema_payment`, `cinema_notification`), **không có khóa ngoại xuyên CSDL** (tham chiếu `booking_id` / `booking_code` chỉ là tham chiếu logic).
- **SPA không truy cập CSDL trực tiếp**: `apps/web` chỉ giao tiếp qua RESTful JSON (`apiClient`, `booking-api`).
- **Biên CSR vs SSR**: toàn bộ luồng nghiệp vụ là CSR SPA; SSR chỉ giới hạn cho 2 route chia sẻ Open Graph tại `services/api/src/routes/share.ts` (`/share/movies/:idOrSlug`, `/share/showtimes/:showtimeId`).
- **Truy vết & an toàn log**: `pino` + `pino-http` lan truyền `X-Request-Id` xuyên suốt Core API → Payment/Notification và redaction tự động các trường nhạy cảm (`authorization`, `cookie`, `x-api-key`, `password`, `token`, `secret`).

---

## 2. Đối chiếu Route thực tế ↔ OpenAPI 3.1 ↔ README Module ↔ ERD

### 2.1. Core API (`services/api` — `packages/shared/openapi.json` & `services/api/openapi.yaml`)

Tổng hợp đặc tả `packages/shared/openapi.json`: **37 paths / 51 operations** (**51/51 đã triển khai và gắn vào `services/api/src/app.ts`**, **0 route chờ triển khai**).

| Method   | Path                                       | Tag       | Auth / Scope                         | Operation ID                | Trạng thái trên nhánh | Ghi chú                                                                |
| -------- | ------------------------------------------ | --------- | ------------------------------------ | --------------------------- | --------------------- | ---------------------------------------------------------------------- |
| `GET`    | `/health`                                  | System    | Public                               | `getApiHealth`              | Đã triển khai         | `routes/health.ts` (`no-store`)                                        |
| `POST`   | `/api/v1/auth/register`                    | Auth      | Public                               | `registerCustomer`          | Đã triển khai         | `routes/auth.ts`, rate limit                                           |
| `POST`   | `/api/v1/auth/verify-email`                | Auth      | Public                               | `verifyEmail`               | Đã triển khai         | `routes/auth.ts`, rate limit                                           |
| `POST`   | `/api/v1/auth/login`                       | Auth      | Public                               | `loginWithPassword`         | Đã triển khai         | `routes/auth.ts`, `HttpOnly` refresh cookie                            |
| `POST`   | `/api/v1/auth/refresh`                     | Auth      | Cookie + `Origin`                    | `refreshAccessToken`        | Đã triển khai         | `verifyCookieOrigin`, rotation + reuse detection                       |
| `POST`   | `/api/v1/auth/logout`                      | Auth      | Cookie + `Origin`                    | `logoutSession`             | Đã triển khai         | `verifyCookieOrigin`, thu hồi phiên                                    |
| `POST`   | `/api/v1/auth/forgot-password`             | Auth      | Public                               | `requestPasswordReset`      | Đã triển khai         | Không dò tài khoản, rate limit                                         |
| `POST`   | `/api/v1/auth/reset-password`              | Auth      | Public                               | `resetPassword`             | Đã triển khai         | Thu hồi toàn bộ refresh token                                          |
| `GET`    | `/api/v1/auth/me`                          | Auth      | Bearer                               | `getCurrentUser`            | Đã triển khai         | `no-store`                                                             |
| `PATCH`  | `/api/v1/auth/me`                          | Auth      | Bearer                               | `updateCurrentUserProfile`  | Đã triển khai         | `no-store`                                                             |
| `POST`   | `/api/v1/auth/change-password`             | Auth      | Bearer                               | `changeCurrentUserPassword` | Đã triển khai         | Thu hồi toàn bộ refresh token                                          |
| `GET`    | `/api/v1/users`                            | Auth      | Bearer (`admin`)                     | `listUsers`                 | Đã triển khai         | `routes/admin-users.ts` (S3-04)                                        |
| `POST`   | `/api/v1/users`                            | Auth      | Bearer (`admin`)                     | `createUser`                | Đã triển khai         | `routes/admin-users.ts` (S3-04)                                        |
| `GET`    | `/api/v1/users/{userId}`                   | Auth      | Bearer (`admin`)                     | `getUserById`               | Đã triển khai         | `routes/admin-users.ts` (S3-04)                                        |
| `PATCH`  | `/api/v1/users/{userId}`                   | Auth      | Bearer (`admin`)                     | `updateUser`                | Đã triển khai         | Khóa tài khoản thu hồi phiên (S3-04)                                   |
| `GET`    | `/api/v1/cinemas`                          | Cinemas   | Public                               | `listCinemas`               | Đã triển khai         | `routes/cinemas.ts`                                                    |
| `POST`   | `/api/v1/cinemas`                          | Cinemas   | Bearer (`admin`)                     | `createCinema`              | Đã triển khai         | `routes/admin-catalog.ts`                                              |
| `GET`    | `/api/v1/cinemas/{cinemaId}`               | Cinemas   | Public                               | `getCinemaById`             | Đã triển khai         | `routes/cinemas.ts`                                                    |
| `PATCH`  | `/api/v1/cinemas/{cinemaId}`               | Cinemas   | Bearer (`admin`)                     | `updateCinema`              | Đã triển khai         | `routes/admin-catalog.ts`                                              |
| `GET`    | `/api/v1/cinemas/{cinemaId}/screens`       | Cinemas   | Public                               | `listCinemaScreens`         | Đã triển khai         | `routes/cinemas.ts`                                                    |
| `POST`   | `/api/v1/cinemas/{cinemaId}/screens`       | Cinemas   | Bearer (`admin`)                     | `createCinemaScreen`        | Đã triển khai         | `routes/admin-catalog.ts`                                              |
| `GET`    | `/api/v1/screens/{screenId}/seats`         | Cinemas   | Bearer (`admin`)                     | `getScreenSeats`            | Đã triển khai         | `routes/admin-catalog.ts` (PR #57)                                     |
| `PUT`    | `/api/v1/screens/{screenId}/seats`         | Cinemas   | Bearer (`admin`)                     | `replaceScreenSeats`        | Đã triển khai         | Giao dịch thay sơ đồ ghế & tùy chọn `rowCount` (PR #57)                |
| `GET`    | `/api/v1/genres`                           | Movies    | Public                               | `listGenres`                | Đã triển khai         | `routes/movies.ts`                                                     |
| `POST`   | `/api/v1/genres`                           | Movies    | Bearer (`admin`)                     | `createGenre`               | Đã triển khai         | `routes/admin-catalog.ts`                                              |
| `GET`    | `/api/v1/movies`                           | Movies    | Public                               | `listMovies`                | Đã triển khai         | `unaccent` + `pg_trgm` không dấu (PR #73), whitelist `sort`            |
| `POST`   | `/api/v1/movies`                           | Movies    | Bearer (`admin`)                     | `createMovie`               | Đã triển khai         | `routes/admin-catalog.ts`                                              |
| `GET`    | `/api/v1/movies/autocomplete`              | Movies    | Public                               | `autocompleteMovies`        | Đã triển khai         | `unaccent` + `pg_trgm` không dấu (PR #73), `limit <= 20`               |
| `GET`    | `/api/v1/movies/{movieId}`                 | Movies    | Public                               | `getMovieById`              | Đã triển khai         | `routes/movies.ts`                                                     |
| `PATCH`  | `/api/v1/movies/{movieId}`                 | Movies    | Bearer (`admin`)                     | `updateMovie`               | Đã triển khai         | `routes/admin-catalog.ts`                                              |
| `GET`    | `/api/v1/pricing-rules`                    | Showtimes | Public                               | `listPricingRules`          | Đã triển khai         | `routes/showtimes.ts`                                                  |
| `POST`   | `/api/v1/pricing-rules`                    | Showtimes | Bearer (`admin`)                     | `createPricingRule`         | Đã triển khai         | `routes/admin-catalog.ts`                                              |
| `GET`    | `/api/v1/concessions`                      | Showtimes | Public                               | `listConcessions`           | Đã triển khai         | `routes/showtimes.ts`                                                  |
| `POST`   | `/api/v1/concessions`                      | Showtimes | Bearer (`admin`)                     | `createConcession`          | Đã triển khai         | `routes/admin-catalog.ts`                                              |
| `GET`    | `/api/v1/showtimes`                        | Showtimes | Public                               | `listShowtimes`             | Đã triển khai         | Lọc ngày VN + `upcomingOnly` (PR #76); response kèm `minPriceVnd`      |
| `POST`   | `/api/v1/showtimes`                        | Showtimes | Bearer (`manager`/`admin`)           | `createShowtime`            | Đã triển khai         | `scopeToCinema`, chống trùng lịch                                      |
| `GET`    | `/api/v1/showtimes/{showtimeId}`           | Showtimes | Public                               | `getShowtimeById`           | Đã triển khai         | `routes/showtimes.ts`                                                  |
| `GET`    | `/api/v1/showtimes/{showtimeId}/seats`     | Showtimes | Public                               | `getShowtimeSeatMap`        | Đã triển khai         | `no-store`                                                             |
| `GET`    | `/api/v1/showtimes/{showtimeId}/attendees` | Showtimes | Bearer (`staff`/`manager`/`admin`)   | `listShowtimeAttendees`     | Đã triển khai         | `scopeToCinema`, S3-01                                                 |
| `PATCH`  | `/api/v1/showtimes/{showtimeId}/status`    | Showtimes | Bearer (`manager`/`admin`)           | `updateShowtimeStatus`      | Đã triển khai         | `scopeToCinema`                                                        |
| `POST`   | `/api/v1/seat-holds`                       | Bookings  | Public / optional Bearer             | `holdSeats`                 | Đã triển khai         | Rate limit + chống giữ ghế ảo                                          |
| `DELETE` | `/api/v1/seat-holds/{holdToken}`           | Bookings  | Public                               | `releaseSeatHolds`          | Đã triển khai         | `routes/seat-holds.ts`                                                 |
| `POST`   | `/api/v1/bookings`                         | Bookings  | Public / optional Bearer             | `createBooking`             | Đã triển khai         | Kèm `showtime` summary (S3-16)                                         |
| `GET`    | `/api/v1/bookings`                         | Bookings  | Bearer                               | `listBookings`              | Đã triển khai         | Batched `showtime` summary (S3-16); `customer`/`staff` đơn cá nhân, `manager` theo rạp (PR #83) |
| `POST`   | `/api/v1/bookings/lookup`                  | Bookings  | Public                               | `lookupPublicBooking`       | Đã triển khai         | Che PII, QR theo `canManage` (S3-11), `showtime` (S3-16)               |
| `GET`    | `/api/v1/bookings/{bookingCode}`           | Bookings  | Bearer                               | `getBookingByCode`          | Đã triển khai         | Anti-IDOR `404`, `showtime` (S3-16); `customer`/`staff` đơn cá nhân, `manager` theo rạp (PR #83) |
| `POST`   | `/api/v1/bookings/{bookingCode}/cancel`    | Bookings  | Optional Bearer / `guestManageToken` | `cancelBooking`             | Đã triển khai         | Hủy trước 2 giờ, chưa soát                                             |
| `POST`   | `/api/v1/tickets/check-in`                 | Bookings  | Bearer (`staff`/`manager`/`admin`)   | `checkInTicket`             | Đã triển khai         | Giao dịch soát 1 lần (S3-06)                                           |
| `POST`   | `/api/v1/internal/webhooks/payment`        | Webhooks  | HMAC-SHA256                          | `receivePaymentWebhook`     | Đã triển khai         | Raw-body HMAC + replay store                                           |
| `GET`    | `/api/v1/reports/revenue`                  | Reports   | Bearer (`manager`/`admin`)           | `getRevenueReport`          | Đã triển khai         | `routes/reports.ts` (S3-09)                                            |
| `GET`    | `/api/v1/reports/occupancy`                | Reports   | Bearer (`manager`/`admin`)           | `getOccupancyReport`        | Đã triển khai         | `routes/reports.ts` (S3-14, PR #62 — capacity-weighted, gồm suất 0 vé) |

### 2.2. Các route tiện ích, SSR & dịch vụ vệ tinh

| Dịch vụ              | Method & Path                                                     | OpenAPI                              | Trạng thái    | Ghi chú                                            |
| -------------------- | ----------------------------------------------------------------- | ------------------------------------ | ------------- | -------------------------------------------------- |
| `@ctbs/api`          | `GET /docs`, `GET /docs/openapi.json`                             | Ngoài OpenAPI                        | Đã triển khai | Swagger UI + JSON thô (`src/docs/openapi.ts`)      |
| `@ctbs/api`          | `GET /share/movies/:idOrSlug`, `GET /share/showtimes/:showtimeId` | Ngoài OpenAPI (HTML SSR)             | Đã triển khai | `routes/share.ts`, escape XSS nghiêm ngặt          |
| `@ctbs/payment`      | `GET /health`                                                     | `services/payment/openapi.yaml`      | Đã triển khai | Kiểm tra PostgreSQL                                |
| `@ctbs/payment`      | `POST /payments/sessions`                                         | `services/payment/openapi.yaml`      | Đã triển khai | `X-API-Key` + `Idempotency-Key`                    |
| `@ctbs/payment`      | `GET /payments/sessions/:id`                                      | `services/payment/openapi.yaml`      | Đã triển khai | `X-API-Key`                                        |
| `@ctbs/payment`      | `POST /payments/sessions/:id/checkout`                            | `services/payment/openapi.yaml`      | Đã triển khai | `Bearer checkoutToken`                             |
| `@ctbs/notification` | `GET /health`                                                     | `services/notification/openapi.yaml` | Đã triển khai | Kiểm tra PostgreSQL + SMTP / Mailtrap Sandbox (PR #54) |
| `@ctbs/notification` | `POST /api/v1/notifications/send`                                 | `services/notification/openapi.yaml` | Đã triển khai | `src/app.ts`, Ed25519 `notification:send` (PR #61) |

### 2.3. Đối chiếu ERD (22 bảng / 3 CSDL cô lập)

Kiểm chứng trực tiếp từ lệnh `createTable(...)` trong Knex migrations đối chiếu với `docs/database-erd.md`:

| CSDL                                                                                 | Số bảng | Danh sách bảng (khớp migrations)                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------ | ------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cinema_api` (`services/api/src/db/migrations/202612010001..202612260007`)           |      19 | `cinemas`, `screens`, `seats`, `users`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`, `genres`, `movies`, `movie_genres`, `pricing_rules`, `holidays`, `concession_items`, `showtimes`, `seat_holds`, `bookings`, `booking_seats`, `booking_concessions`, `processed_webhook_events` |
| `cinema_payment` (`services/payment/src/db/migrations/202612010001`, `202612100001`) |       2 | `payment_transactions`, `webhook_deliveries`                                                                                                                                                                                                                                                                   |
| `cinema_notification` (`services/notification/src/db/migrations/202612010001`)       |       1 | `notification_logs`                                                                                                                                                                                                                                                                                            |

Ghi chú: migration `202612260007_add_unaccent_movie_search.js` (PR #73) bổ sung extension `unaccent`, hàm `immutable_unaccent(text)` và chỉ mục GIN `idx_movies_title_unaccent_trgm` trên bảng `movies` (số bảng `cinema_api` giữ nguyên **19 bảng**).

Tài liệu README module, ERD và đặc tả đã được rà soát và đồng bộ trong nhánh này: `docs/database-erd.md`, `services/api/README.md`, `services/api/src/db/README.md`, `services/api/src/routes/README.md`, `services/api/src/repositories/README.md`, `services/payment/README.md`, `services/notification/README.md`, `services/notification/openapi.yaml`, `packages/shared/README.md`.

---

## 3. Luồng Webhook Thanh toán & Phát hành Vé điện tử (End-to-End)

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser (SPA)
  participant API as Core API (@ctbs/api)
  participant PAY as Payment Service (@ctbs/payment)
  participant NOTI as Notification Service (@ctbs/notification)
  participant SMTP as Mailpit / SMTP / Mailtrap

  B->>API: POST /api/v1/seat-holds
  API-->>B: 200 { holdToken, expiresAt }
  B->>API: POST /api/v1/bookings (holdToken, concessions)
  API->>PAY: POST /payments/sessions (X-API-Key, Idempotency-Key)
  PAY-->>API: 201 { paymentId, checkoutToken, status, expiresAt }
  API-->>B: 201 { booking, paymentUrl, paymentCheckoutToken, guestManageToken }
  B->>PAY: POST /payments/sessions/:id/checkout (Bearer checkoutToken, SUCCESS)
  PAY->>PAY: SELECT FOR UPDATE -> commit terminal state + webhook_deliveries
  PAY->>API: POST /api/v1/internal/webhooks/payment (HMAC-SHA256 + Timestamp + Event ID)
  API->>API: Verify raw-body HMAC, ±300s timestamp, claim eventId in processed_webhook_events
  API->>API: Confirm booking, generate opaque TKT-<32-hex> per seat + gst_v1.* (guest only)
  opt status == "processed" && transition == "confirmed"
    API->>NOTI: POST /api/v1/notifications/send (Ed25519 JWT <= 60s, X-Request-Id)
    NOTI->>SMTP: Send HTML/text + QR PNG (SMTP / Mailtrap HTTPS)
    NOTI-->>API: 200 { notificationId, status: "sent" }
  end
  API-->>PAY: 200 { received: true, eventId, status: "processed" | "duplicate" }
```

**Tính bất biến và cô lập lỗi**:

- **Khởi tạo thanh toán lỗi**: Core API gọi `markBookingPaymentInitFailed` để chuyển đơn `pending_payment` sang `cancelled` và giải phóng ghế. Lưu ý `POST /payments/sessions` của Payment Service không trả `paymentUrl`; Core API tự ghép `paymentUrl` trong `services/api/src/lib/payment-client.ts` từ `PAYMENT_PUBLIC_URL` + `paymentId`.
- **Webhook gửi lặp (`eventId` đã xử lý)**: `INSERT INTO processed_webhook_events ... ON CONFLICT (event_id) DO NOTHING` trả `200 { received: true, eventId, status: "duplicate" }` và **không** gửi lại email.
- **Mất kết nối Notification**: Core API `await` lệnh `sendNotification(...)` trong `try/catch` **trước** khi trả `200 OK` cho Payment Service. Giao dịch xác nhận đơn trong `cinema_api` không bị rollback và phản hồi ACK vẫn là `200 OK`; lỗi gửi mail chỉ được ghi log có cấu trúc kèm `requestId`.
- **Phân tách quyền quản lý vé**: vé thành viên (`user_id IS NOT NULL`) **không** phát hành `guestManageToken` qua email; vé khách vãng lai nhận token ký có hạn `gst_v1.<payload>.<sig>` (hạn tới giờ kết thúc suất + 24 giờ mặc định), đồng thời giữ tương thích với `gst_<hex>` của phiên đặt hiện tại (chỉ lưu hash SHA-256 trong DB).

---

## 4. Tổng hợp 3 Kỹ thuật Xác thực Liên dịch vụ (Server-to-Server)

| Cơ chế                                              | Tuyến áp dụng                                                                | Triển khai chính                                                                            | Quy tắc bảo mật                                                                                                                                                                                   | Mã lỗi                                                        |
| --------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| **API Key (`X-API-Key`)** + **Checkout Capability** | Core API → Payment (`/payments/sessions*`) & Browser → Payment (`/checkout`) | `services/payment/src/middleware/api-key.ts`, `services/payment/src/payments/repository.ts` | Băm SHA-256 cố định độ dài và so sánh `timingSafeEqual`, từ chối header trùng lặp; `checkoutToken` 256-bit theo từng phiên chỉ lưu hash trong DB                                                  | `401` (sai API key), `404` (thiếu/sai capability tránh dò ID) |
| **HMAC-SHA256 Webhook**                             | Payment → Core API (`POST /api/v1/internal/webhooks/payment`)                | `services/payment/src/security/hmac.ts`, `services/api/src/lib/payment-webhook.ts`          | Ký chính xác `v1.<timestamp>.<eventId>.<rawBody>`, cửa sổ lệch thời gian `±300s`, so sánh `timingSafeEqual`, chống phát lại bằng bảng `processed_webhook_events`                                  | `401` (sai chữ ký / hết hạn), `200 duplicate` (đã xử lý)      |
| **Ed25519 Service JWT (`EdDSA`)**                   | Core API → Notification (`POST /api/v1/notifications/send`)                  | `services/api/src/lib/notification-client.ts`, `services/notification/src/service-auth.ts`  | Bất đối xứng PKCS8 private key (Core API) / SPKI public key (Notification); bắt buộc `iss=core-api`, `aud=notification`, `scope=notification:send`, `1 <= exp - iat <= 60s`, `clockTolerance = 0` | `401` (sai chữ ký/aud/exp), `403` (thiếu scope)               |

---

## 5. Bằng chứng OpenAPI 3.1, Swagger UI & Ví dụ API đã che dữ liệu

### 5.1. Kiểm tra đồng bộ OpenAPI & Redocly

Lệnh kiểm tra chạy trên nhánh `docs/api-evidence` (đã đồng bộ với `main`):

```bash
npm run generate:openapi
git diff --exit-code packages/shared/openapi.json services/api/openapi.yaml
npm run lint:openapi
```

Kết quả thực tế:

- `packages/shared/openapi.json`: **valid** (`0` errors, `0` warnings).
- `services/api/openapi.yaml`: **valid** (`0` errors, `0` warnings).
- `services/payment/openapi.yaml`: **valid** (`0` errors, `3` warnings tồn sẵn: `info-license`, `operation-4xx-response`, `no-unused-components`).
- `services/notification/openapi.yaml`: **valid** (`0` errors, `2` warnings tồn sẵn ở `info`/`/health`: `info-license`, `operation-4xx-response`; `POST /api/v1/notifications/send` `0` warnings).
- Swagger UI phục vụ tại `GET /docs`, đặc tả JSON thô tại `GET /docs/openapi.json` (Core API).

### 5.2. Ví dụ JSON đã che dữ liệu (tổng hợp minh họa)

#### a) `GET /api/v1/bookings?page=1&pageSize=10` (`200 OK` — S3-16)

Đơn tạo lúc `09:01` giờ Việt Nam (`02:01Z`) cho suất chiếu `19:30` giờ Việt Nam (`12:30Z`):

```json
{
  "data": [
    {
      "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      "bookingCode": "CNM-DEMO1234",
      "showtimeId": "77777777-7777-4777-8777-777777777701",
      "cinemaId": "11111111-1111-4111-8111-111111111101",
      "showtime": {
        "id": "77777777-7777-4777-8777-777777777701",
        "movieId": "55555555-5555-4555-8555-555555555502",
        "movieTitle": "Hanh Trinh Ngan Ha",
        "cinemaId": "11111111-1111-4111-8111-111111111101",
        "cinemaName": "AURA Lang Dai Hoc",
        "screenId": "22222222-2222-4222-8222-222222222201",
        "screenName": "Phong 01",
        "format": "2D",
        "startsAt": "2026-12-25T12:30:00.000Z",
        "endsAt": "2026-12-25T14:45:00.000Z"
      },
      "userId": "33333333-3333-4333-8333-333333333304",
      "customerName": "Khach Demo",
      "customerEmail": "demo@example.com",
      "customerPhone": "0900000000",
      "status": "confirmed",
      "seatsTotalVnd": 125000,
      "concessionsTotalVnd": 95000,
      "totalAmountVnd": 220000,
      "paymentTransactionId": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
      "paymentExpiresAt": "2026-12-25T02:11:00.000Z",
      "confirmedAt": "2026-12-25T02:02:00.000Z",
      "cancelledAt": null,
      "cancellationReason": null,
      "seats": [
        {
          "id": "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
          "seatId": "88888888-8888-4888-8888-888888888801",
          "seatCode": "E5",
          "seatType": "vip",
          "unitPriceVnd": 125000,
          "status": "confirmed",
          "ticketQrCode": "<REDACTED_TICKET_QR>",
          "checkedInAt": null
        }
      ],
      "concessions": [
        {
          "id": "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1",
          "concessionItemId": "99999999-9999-4999-8999-999999999901",
          "itemName": "Combo Solo",
          "quantity": 1,
          "unitPriceVnd": 95000,
          "lineTotalVnd": 95000
        }
      ],
      "createdAt": "2026-12-25T02:01:00.000Z",
      "updatedAt": "2026-12-25T02:02:00.000Z"
    }
  ],
  "pagination": { "page": 1, "pageSize": 10, "totalItems": 1, "totalPages": 1 }
}
```

#### b) `POST /api/v1/bookings/lookup` (`200 OK` — không kèm `guestManageToken`)

```json
{
  "bookingCode": "CNM-DEMO1234",
  "showtimeId": "77777777-7777-4777-8777-777777777701",
  "cinemaId": "11111111-1111-4111-8111-111111111101",
  "showtime": {
    "id": "77777777-7777-4777-8777-777777777701",
    "movieId": "55555555-5555-4555-8555-555555555502",
    "movieTitle": "Hanh Trinh Ngan Ha",
    "cinemaId": "11111111-1111-4111-8111-111111111101",
    "cinemaName": "AURA Lang Dai Hoc",
    "screenId": "22222222-2222-4222-8222-222222222201",
    "screenName": "Phong 01",
    "format": "2D",
    "startsAt": "2026-12-25T12:30:00.000Z",
    "endsAt": "2026-12-25T14:45:00.000Z"
  },
  "status": "confirmed",
  "maskedCustomerName": "K**** D***",
  "maskedCustomerEmail": "de***@example.com",
  "maskedCustomerPhone": "090***0000",
  "seatsTotalVnd": 125000,
  "concessionsTotalVnd": 95000,
  "totalAmountVnd": 220000,
  "confirmedAt": "2026-12-25T02:02:00.000Z",
  "canManage": false,
  "seats": [
    {
      "id": "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
      "seatId": "88888888-8888-4888-8888-888888888801",
      "seatCode": "E5",
      "seatType": "vip",
      "unitPriceVnd": 125000,
      "status": "confirmed",
      "ticketQrCode": null,
      "checkedInAt": null
    }
  ],
  "concessions": [
    {
      "id": "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1",
      "concessionItemId": "99999999-9999-4999-8999-999999999901",
      "itemName": "Combo Solo",
      "quantity": 1,
      "unitPriceVnd": 95000,
      "lineTotalVnd": 95000
    }
  ]
}
```

#### c) `POST /api/v1/tickets/check-in` (`200 OK` / `409` / `422`)

- Thành công (`200 OK`):

```json
{
  "bookingCode": "CNM-DEMO1234",
  "bookingSeatId": "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
  "showtimeId": "77777777-7777-4777-8777-777777777701",
  "cinemaId": "11111111-1111-4111-8111-111111111101",
  "ticketQrCode": "<REDACTED_TICKET_QR>",
  "seatCode": "E5",
  "seatType": "vip",
  "customerName": "Khach Demo",
  "movieTitle": "Hanh Trinh Ngan Ha",
  "cinemaName": "AURA Lang Dai Hoc",
  "screenName": "Phong 01",
  "startsAt": "2026-12-25T12:30:00.000Z",
  "checkedInAt": "2026-12-25T12:15:00.000Z",
  "checkedInBy": "33333333-3333-4333-8333-333333333303",
  "checkedInByName": "Staff Demo"
}
```

- Lỗi soát lặp (`409 Conflict`): `{ "error": { "code": "TICKET_ALREADY_CHECKED_IN", "message": "Ticket has already been checked in" }, "requestId": "req-demo-01" }`
- Lỗi sai suất trong cùng rạp (`422 Unprocessable Entity`): `{ "error": { "code": "TICKET_SHOWTIME_MISMATCH", "message": "Ticket does not belong to the selected showtime" }, "requestId": "req-demo-02" }`

#### d) `POST /api/v1/internal/webhooks/payment` (headers + payload + response)

Headers:

```text
Content-Type: application/json
X-Webhook-Timestamp: 1798164120
X-Webhook-Event-Id: cccccccc-cccc-4ccc-8ccc-ccccccccccc1
X-Webhook-Signature: <REDACTED_HMAC_SHA256>
X-Request-Id: req-demo-webhook-01
```

Request payload:

```json
{
  "eventId": "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
  "eventType": "payment.succeeded",
  "transactionId": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
  "bookingId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  "bookingCode": "CNM-DEMO1234",
  "amountVnd": 220000,
  "currency": "VND",
  "provider": "mock_gateway",
  "status": "succeeded",
  "occurredAt": "2026-12-25T02:02:00.000Z",
  "failureReason": null
}
```

Response (`200 OK`): `{ "received": true, "eventId": "cccccccc-cccc-4ccc-8ccc-ccccccccccc1", "status": "processed" }` (hoặc `"status": "duplicate"` khi phát lại).

#### e) `GET /api/v1/reports/revenue?from=2026-12-01&to=2026-12-31&groupBy=day` (`200 OK`)

```json
{
  "from": "2026-12-01",
  "to": "2026-12-31",
  "groupBy": "day",
  "summary": {
    "totalBookings": 2,
    "totalTicketsSold": 3,
    "totalSeatsRevenueVnd": 395000,
    "totalConcessionsRevenueVnd": 95000,
    "totalRevenueVnd": 490000
  },
  "buckets": [
    {
      "key": "2026-12-25",
      "label": "25/12/2026",
      "bookingsCount": 2,
      "ticketsSold": 3,
      "seatsRevenueVnd": 395000,
      "concessionsRevenueVnd": 95000,
      "totalRevenueVnd": 490000
    }
  ]
}
```

#### f) `GET /api/v1/reports/occupancy?from=2026-12-01&to=2026-12-31` (`200 OK` — S3-14)

Dùng cùng bộ số liệu đối soát Sprint 3 (2 suất chiếu cùng phim/rạp với 10 và 20 ghế, bán tổng cộng 3 vé → tỷ lệ lấp đầy có trọng số sức chứa = `3 / 30 = 10%`):

```json
{
  "from": "2026-12-01",
  "to": "2026-12-31",
  "totalShowtimes": 2,
  "totalSeats": 30,
  "totalSoldSeats": 3,
  "averageOccupancyRate": 10,
  "items": [
    {
      "showtimeId": "77777777-7777-4777-8777-777777777701",
      "cinemaId": "11111111-1111-4111-8111-111111111101",
      "cinemaName": "AURA Lang Dai Hoc",
      "screenId": "22222222-2222-4222-8222-222222222201",
      "screenName": "Phong 01",
      "movieId": "55555555-5555-4555-8555-555555555502",
      "movieTitle": "Hanh Trinh Ngan Ha",
      "startsAt": "2026-12-25T12:30:00.000Z",
      "totalSeats": 10,
      "soldSeats": 1,
      "occupancyRate": 10
    },
    {
      "showtimeId": "77777777-7777-4777-8777-777777777702",
      "cinemaId": "11111111-1111-4111-8111-111111111101",
      "cinemaName": "AURA Lang Dai Hoc",
      "screenId": "22222222-2222-4222-8222-222222222202",
      "screenName": "Phong 02",
      "movieId": "55555555-5555-4555-8555-555555555502",
      "movieTitle": "Hanh Trinh Ngan Ha",
      "startsAt": "2026-12-25T14:30:00.000Z",
      "totalSeats": 20,
      "soldSeats": 2,
      "occupancyRate": 10
    }
  ]
}
```

---

## 6. Hạng mục còn mở trước Mốc 3

- **Trạng thái hợp đồng API & ERD**: **100% đặc tả OpenAPI 3.1 trên cả 3 dịch vụ** đã khớp mã nguồn (`51/51` Core API gồm **S3-14** PR #62, `4/4` Payment, `2/2` Notification gồm `POST /api/v1/notifications/send` bổ sung trên nhánh này) và toàn bộ **22 bảng / 3 CSDL** (gồm migration `202612260007` PR #73) đã được đối chiếu trong `docs/database-erd.md`.
- **Hạng mục ngoài API (kiểm thử E2E Mốc 3)**:
  - **S3-22 (Playwright L5 — TV1-Trường)**: đang mở tại **PR #77** (nhánh `test/showtime-operations`).
  - **S3-21 (Playwright L3/L4 — TV5-Cường)**: đang mở tại **PR #79** (nhánh `test/customer-guest-booking`).
