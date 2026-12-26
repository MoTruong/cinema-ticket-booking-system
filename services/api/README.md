# `@ctbs/api`

Core back-end service for Cinema Ticket Booking System (Node.js 22, Express 5, PostgreSQL 17, Knex 3).

## Scope

- Auth & RBAC (`guest`, `customer`, `staff`, `manager`, `admin`) — see [`docs/auth-rbac-architecture.md`](../../docs/auth-rbac-architecture.md)
- Cinemas, rooms, seats, genres, movies, pricing, combos, showtimes
- Seat hold & booking lifecycle, ticket check-in, reports
- Swagger UI (OpenAPI 3.1) & SSR share page

## HTTP Middleware Stack

- **Env validation (fail-fast)**: `parseApiEnv` validates `API_PORT`, `LOG_LEVEL`, `CORS_ORIGIN` (disallows `*`), `API_PUBLIC_URL` (optional canonical HTTP(S) base URL), `JSON_BODY_LIMIT`, `RATE_LIMIT_*`, and `TRUST_PROXY` with Zod 4 on startup.
- **Structured logging & correlation**: `pino` + `pino-http` JSON logs with `X-Request-Id` propagation and redaction for `authorization`, `cookie`, `x-api-key`, `password`, `token`, and `secret` fields.
- **Security & DoS protection**: `helmet` (strict CSP on API routes, Swagger-compatible CSP on `/docs`), strict `cors` allowlist with `credentials: true`, `compression`, `cookie-parser`, JSON body limit (`413 PAYLOAD_TOO_LARGE`), `express-rate-limit` (`429 RATE_LIMIT_EXCEEDED`, skipping `/health`), and a global error handler (`400`/`404`/`500` without stack trace leaks).

## Modules

- [`src/db/README.md`](./src/db/README.md): Knex 3 configuration, migrations (19 tables in `cinema_api`), and idempotent seeds.
- [`src/auth/README.md`](./src/auth/README.md): JWT 15m (`HS256` via `jose`), fail-fast auth configuration, Knex auth repository, auth service, and refresh token rotation & reuse detection.
- [`src/middlewares/README.md`](./src/middlewares/README.md): Express 5 `authenticate`, `authorize`, `scopeToCinema`, and `verifyCookieOrigin` middlewares.
- [`src/repositories/README.md`](./src/repositories/README.md): Parameterized Knex repositories for public catalog/showtime queries, transactional admin CRUD writes, seat maps, atomic seat holds, showtime lifecycle operations, bookings, and payment webhooks.
- [`src/routes/README.md`](./src/routes/README.md): Express 5 routers for health, SSR share links, `/api/v1/auth/*`, public catalog/showtime read APIs, RBAC-protected admin catalog CRUD APIs, seat holds, showtime operations, bookings, and internal S2S webhooks.

## Endpoints

| Method   | Path                                      | Description                                                                                                                                                                                                                                                 |
| -------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/health`                                 | Readiness probe checking process uptime and PostgreSQL `SELECT 1` (`200` / `503`, `Cache-Control: no-store`).                                                                                                                                               |
| `GET`    | `/docs`                                   | Swagger UI rendering the OpenAPI 3.1 specification (auto-loaded from `@ctbs/shared/openapi.json` if present).                                                                                                                                               |
| `GET`    | `/docs/openapi.json`                      | Raw OpenAPI 3.1 JSON specification.                                                                                                                                                                                                                         |
| `GET`    | `/share/movies/:idOrSlug`                 | SSR HTML5 share page with Open Graph tags, VN showtimes/VND pricing, and strict XSS escaping (`404` if missing).                                                                                                                                            |
| `GET`    | `/share/showtimes/:showtimeId`            | SSR HTML5 share page for a specific showtime with `Asia/Ho_Chi_Minh` time, VND seat prices, and XSS escaping (`404` if missing).                                                                                                                            |
| `POST`   | `/api/v1/auth/register`                   | Register customer account and dispatch Ed25519 email verification notification (`201`, `400`, `409`, `429`).                                                                                                                                                |
| `POST`   | `/api/v1/auth/verify-email`               | Verify customer email with one-time token (`200`, `400`, `429`).                                                                                                                                                                                            |
| `POST`   | `/api/v1/auth/login`                      | Authenticate user, return 15m JWT, and set `HttpOnly`/`SameSite=Strict` refresh cookie (`200`, `400`, `401`, `429`).                                                                                                                                        |
| `POST`   | `/api/v1/auth/refresh`                    | Verify `Origin`, rotate refresh token, and revoke family on reuse detection (`200`, `401`, `403`, `429`).                                                                                                                                                   |
| `POST`   | `/api/v1/auth/logout`                     | Verify `Origin`, revoke refresh token, and clear session cookie (`200`, `403`).                                                                                                                                                                             |
| `POST`   | `/api/v1/auth/forgot-password`            | Queue Ed25519 password reset email without account enumeration (`200`, `400`, `429`).                                                                                                                                                                       |
| `POST`   | `/api/v1/auth/reset-password`             | Reset password with one-time token and revoke all active refresh tokens (`200`, `400`, `429`).                                                                                                                                                              |
| `GET`    | `/api/v1/auth/me`                         | Get authenticated user profile DTO (`200`, `401`, `Cache-Control: no-store`).                                                                                                                                                                               |
| `PATCH`  | `/api/v1/auth/me`                         | Update authenticated user `fullName` / `phone` (`200`, `400`, `401`, `Cache-Control: no-store`).                                                                                                                                                            |
| `POST`   | `/api/v1/auth/change-password`            | Verify current password, update hash, and revoke all active refresh tokens (`200`, `400`, `401`).                                                                                                                                                           |
| `GET`    | `/api/v1/users`                           | `[admin]` Paginated user list filtered by `role`, `cinemaId`, `isActive`, `q` with whitelisted sorting (`Cache-Control: no-store`).                                                                                                                         |
| `POST`   | `/api/v1/users`                           | `[admin]` Create a user account with role/cinema scope validation (`201`, `400`/`404`/`409`, `Cache-Control: no-store`).                                                                                                                                    |
| `GET`    | `/api/v1/users/:userId`                   | `[admin]` Get user account details and assigned cinema (`200`, `400`/`404`, `Cache-Control: no-store`).                                                                                                                                                     |
| `PATCH`  | `/api/v1/users/:userId`                   | `[admin]` Update role, cinema, `isEmailVerified`, or lock status (`account_locked` revokes sessions; `200`, `400`/`404`/`409`).                                                                                                                             |
| `GET`    | `/api/v1/cinemas`                         | Paginated list of cinemas filtered by `city`, `isActive`, or `q`.                                                                                                                                                                                           |
| `POST`   | `/api/v1/cinemas`                         | `[admin]` Create a cinema (`201`, `409` on duplicate slug).                                                                                                                                                                                                 |
| `GET`    | `/api/v1/cinemas/:cinemaId`               | Cinema details by UUID (`404` if not found).                                                                                                                                                                                                                |
| `PATCH`  | `/api/v1/cinemas/:cinemaId`               | `[admin]` Update cinema attributes (`200`, `404` if not found, `409` on duplicate slug).                                                                                                                                                                    |
| `GET`    | `/api/v1/cinemas/:cinemaId/screens`       | Screens belonging to a cinema (`404` if cinema not found).                                                                                                                                                                                                  |
| `POST`   | `/api/v1/cinemas/:cinemaId/screens`       | `[admin]` Add a screen to a cinema (`201`, `404` if cinema not found, `409` on duplicate screen name).                                                                                                                                                      |
| `GET`    | `/api/v1/screens/:screenId/seats`         | `[admin]` Get screen metadata (`screenId`, `name`, `rowCount`, `colCount`) and ordered seat layout (`200`, `400`/`401`/`403`/`404`).                                                                                                                        |
| `PUT`    | `/api/v1/screens/:screenId/seats`         | `[admin]` Replace a screen seat layout (`standard`, `vip`, `couple`) and optionally update `rowCount` inside a transaction (`200`, `400`/`404`/`409`).                                                                                                      |
| `GET`    | `/api/v1/genres`                          | List all movie genres.                                                                                                                                                                                                                                      |
| `POST`   | `/api/v1/genres`                          | `[admin]` Create a movie genre (`201`, `409` on duplicate name/slug).                                                                                                                                                                                       |
| `GET`    | `/api/v1/movies`                          | Paginated movies filtered by `status`, `genreId`, `q` (`unaccent` + `pg_trgm` Vietnamese diacritic-insensitive search, PR #73) with whitelisted `sortBy`/`sortOrder`.                                                                                       |
| `GET`    | `/api/v1/movies/autocomplete`             | Lightweight movie suggestions using `unaccent` + `pg_trgm` diacritic-insensitive Vietnamese search (PR #73), ranked by prefix match and release status (`limit <= 20`).                                                                                     |
| `GET`    | `/api/v1/movies/:movieId`                 | Movie details with linked genres (`404` if not found).                                                                                                                                                                                                      |
| `POST`   | `/api/v1/movies`                          | `[admin]` Create a movie and assign genre relations in a transaction (`201`, `400` unknown genre, `409` slug).                                                                                                                                              |
| `PATCH`  | `/api/v1/movies/:movieId`                 | `[admin]` Update a movie and optionally replace its genres (`200`, `400`/`404`/`409`).                                                                                                                                                                      |
| `GET`    | `/api/v1/showtimes`                       | Paginated showtimes filtered by `cinemaId`, `movieId`, `date` (VN), `format`, `timeSlot`, `status`, `minPriceVnd`.                                                                                                                                          |
| `GET`    | `/api/v1/showtimes/:showtimeId`           | Showtime details with movie/cinema/screen names and `minPriceVnd` (`404` if not found).                                                                                                                                                                     |
| `GET`    | `/api/v1/showtimes/:showtimeId/seats`     | Real-time seat map, availability (`available`/`held`/`booked`), and VND prices (`Cache-Control: no-store`).                                                                                                                                                 |
| `GET`    | `/api/v1/showtimes/:showtimeId/attendees` | Paginated per-seat confirmed attendees list with `status`/`q` filters and showtime-wide check-in summary (`staff`/`manager`/`admin` + `scopeToCinema`, `no-store`).                                                                                         |
| `POST`   | `/api/v1/showtimes`                       | Schedule non-overlapping showtime (`manager`/`admin` + `scopeToCinema`, `409` on overlap).                                                                                                                                                                  |
| `PATCH`  | `/api/v1/showtimes/:showtimeId/status`    | Transition showtime lifecycle status (`manager`/`admin` + `scopeToCinema`).                                                                                                                                                                                 |
| `POST`   | `/api/v1/seat-holds`                      | Atomically hold 1–8 seats (`409` conflict, `422` orphan/couple violation, `429` rate/anti-ghost limit).                                                                                                                                                     |
| `DELETE` | `/api/v1/seat-holds/:holdToken`           | Release active held seats for a hold session token.                                                                                                                                                                                                         |
| `POST`   | `/api/v1/bookings`                        | Convert active seat holds into `pending_payment` booking and create Payment Service session (`201`, rate-limited).                                                                                                                                          |
| `GET`    | `/api/v1/bookings`                        | List bookings with batched embedded `showtime` summary (`movieTitle`, `cinemaName`, `screenName`, `format`, `startsAt`, `endsAt`; `customer` own history, `staff`/`manager` scoped to cinema, `admin` all, paginated).                                      |
| `POST`   | `/api/v1/bookings/lookup`                 | Public guest ticket lookup by `bookingCode` with masked PII and embedded `showtime` summary (`canManage: false` & `ticketQrCode: null` without valid token; reveals opaque entry QR codes only for confirmed guest bookings when authorized, rate-limited). |
| `GET`    | `/api/v1/bookings/:bookingCode`           | Full booking detail including embedded `showtime` summary with anti-IDOR ownership/cinema-scope check (`404` for non-owners).                                                                                                                               |
| `POST`   | `/api/v1/bookings/:bookingCode/cancel`    | Cancel eligible booking (`customer`/`manager`/`admin` or guest with checkout/emailed `guestManageToken`) and release seats.                                                                                                                                 |
| `POST`   | `/api/v1/tickets/check-in`                | Single-use e-ticket QR check-in bound to `showtimeId` (`staff`/`manager`/`admin` + `scopeToCinema`, rate-limited, `no-store`).                                                                                                                              |
| `POST`   | `/api/v1/internal/webhooks/payment`       | Verify HMAC-SHA256 + 5m timestamp + `processed_webhook_events` replay store, confirm/cancel booking, issue opaque per-seat `TKT-...` QR codes & send expiring guest manage link/token (guests only).                                                        |
| `GET`    | `/api/v1/pricing-rules`                   | Active pricing rules matrix (optionally filtered by `cinemaId`, including chain-wide defaults).                                                                                                                                                             |
| `POST`   | `/api/v1/pricing-rules`                   | `[admin]` Create a pricing rule (`201`, `404` if specified `cinemaId` does not exist).                                                                                                                                                                      |
| `GET`    | `/api/v1/concessions`                     | Active popcorn/drink combos (optionally filtered by `cinemaId`, including chain-wide items).                                                                                                                                                                |
| `POST`   | `/api/v1/concessions`                     | `[admin]` Create a concession combo (`201`, `404` if specified `cinemaId` does not exist).                                                                                                                                                                  |
| `GET`    | `/api/v1/reports/revenue`                 | `[manager/admin]` Aggregate ticket & concession revenue by VN day, month, cinema, or movie (`Cache-Control: no-store`).                                                                                                                                     |
| `GET`    | `/api/v1/reports/occupancy`               | `[manager/admin]` Compute capacity-weighted showtime seat occupancy rates across `on_sale`/`started`/`completed` showtimes (including zero-ticket showtimes, filtered by VN date range, `cinemaId`, `movieId`; `no-store`).                                 |

## Environment Variables

| Variable                                | Default                      | Description                                                                     |
| --------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------- |
| `NODE_ENV`                              | `development`                | Runtime mode (`development`, `test`, `production`).                             |
| `API_PORT`                              | `3000`                       | HTTP listen port (`1`–`65535`).                                                 |
| `LOG_LEVEL`                             | `info`                       | Pino log level (`fatal`..`silent`).                                             |
| `CORS_ORIGIN`                           | _(required)_                 | Comma-separated allowed origins (no `*` allowed).                               |
| `API_PUBLIC_URL`                        | _(optional)_                 | Canonical HTTP(S) base URL for SSR `og:url` (`Cache-Control: public`).          |
| `JSON_BODY_LIMIT`                       | `100kb`                      | Maximum JSON/urlencoded request body size.                                      |
| `RATE_LIMIT_WINDOW_MS`                  | `900000`                     | Global rate-limit window in milliseconds.                                       |
| `RATE_LIMIT_MAX`                        | `300`                        | Maximum requests per window per IP.                                             |
| `TRUST_PROXY`                           | `false`                      | Express `trust proxy` setting (`false`, `true`, or hop count).                  |
| `OPENAPI_SPEC_PATH`                     | _(optional)_                 | Custom path to an OpenAPI 3.1 JSON file.                                        |
| `API_DATABASE_URL`                      | _(required at runtime)_      | PostgreSQL 17 connection string (see [`.env.example`](../../.env.example)).     |
| `JWT_SECRET`                            | _(required at runtime)_      | HS256 signing key (at least 32 UTF-8 bytes).                                    |
| `JWT_ISSUER`                            | _(required at runtime)_      | Expected JWT `iss` claim (e.g. `cinema-ticket-booking-system`).                 |
| `JWT_AUDIENCE`                          | _(required at runtime)_      | Expected JWT `aud` claim (e.g. `cinema-ticket-booking-web`).                    |
| `JWT_ACCESS_TTL_SECONDS`                | `900`                        | Access token lifetime in seconds (`1`–`900`).                                   |
| `REFRESH_TOKEN_TTL_DAYS`                | `7`                          | Refresh token lifetime in days.                                                 |
| `AUTH_COOKIE_NAME`                      | `ctbs_refresh_token`         | Name of the `HttpOnly` refresh token cookie.                                    |
| `AUTH_COOKIE_PATH`                      | `/api/v1/auth`               | Cookie `Path` restriction.                                                      |
| `AUTH_COOKIE_SECURE`                    | `false` (`true` in prod)     | Cookie `Secure` attribute (must be `true` in production).                       |
| `NOTIFICATION_SERVICE_URL`              | _(required at runtime)_      | Base URL for `services/notification` (e.g. `http://notification:3002`).         |
| `SERVICE_TOKEN_PRIVATE_KEY`             | _(required at runtime)_      | Ed25519 PKCS8 private PEM for S2S tokens (`exp <= 60s`).                        |
| `SERVICE_TOKEN_ISSUER`                  | `core-api`                   | Issuer claim for Ed25519 S2S tokens.                                            |
| `SERVICE_TOKEN_AUDIENCE`                | `notification`               | Audience claim for Ed25519 S2S tokens.                                          |
| `NOTIFICATION_SEND_PATH`                | `/api/v1/notifications/send` | Target path for notification dispatch requests.                                 |
| `NOTIFICATION_TIMEOUT_MS`               | `5000`                       | HTTP request timeout in milliseconds when calling `services/notification`.      |
| `SERVICE_TOKEN_TTL_SECONDS`             | `60`                         | Ed25519 S2S token lifetime in seconds (`1`–`60`).                               |
| `SEAT_HOLD_TTL_SECONDS`                 | `600`                        | Temporary seat hold TTL in seconds (10 minutes default).                        |
| `SEAT_HOLD_RATE_LIMIT_WINDOW_MS`        | `60000`                      | Seat-hold route rate-limit window in milliseconds.                              |
| `SEAT_HOLD_RATE_LIMIT_MAX`              | `20`                         | Maximum `POST /api/v1/seat-holds` requests per window per IP.                   |
| `SEAT_HOLD_MAX_ACTIVE_PER_USER`         | `8`                          | Maximum active held seats across shows per authenticated user.                  |
| `SEAT_HOLD_MAX_ACTIVE_PER_IP`           | `16`                         | Maximum active held seats across shows per guest IP address.                    |
| `BOOKING_CANCEL_MIN_HOURS`              | `2`                          | Minimum hours before showtime to allow cancelling a `confirmed` booking.        |
| `BOOKING_CHECK_IN_OPEN_MINUTES_BEFORE`  | `30`                         | Minutes before showtime start when ticket check-in opens for `on_sale`.         |
| `BOOKING_CHECK_IN_RATE_LIMIT_WINDOW_MS` | `60000`                      | Ticket check-in route rate-limit window in milliseconds.                        |
| `BOOKING_CHECK_IN_RATE_LIMIT_MAX`       | `60`                         | Maximum `POST /api/v1/tickets/check-in` requests per window per IP.             |
| `BOOKING_GUEST_MANAGE_GRACE_HOURS`      | `24`                         | Hours after showtime end that an emailed signed guest manage token stays valid. |
| `BOOKING_GUEST_MANAGE_TOKEN_SECRET`     | _(optional; falls back)_     | Optional >= 32-byte secret to sign emailed guest manage tokens (`gst_v1.*`).    |
| `PAYMENT_SERVICE_URL`                   | _(required at runtime)_      | Internal base URL for `@ctbs/payment` (e.g. `http://payment:3001`).             |
| `PAYMENT_PUBLIC_URL`                    | `PAYMENT_SERVICE_URL`        | Browser-reachable base URL used to construct returned `paymentUrl`.             |
| `INTERNAL_API_KEY`                      | _(required at runtime)_      | S2S API key sent to `@ctbs/payment` (`X-API-Key`).                              |
| `PAYMENT_WEBHOOK_SECRET`                | _(required at runtime)_      | HMAC-SHA256 secret (>= 32 chars) verifying incoming payment webhooks.           |
| `PAYMENT_WEBHOOK_MAX_AGE_SECONDS`       | `300`                        | Maximum allowed webhook timestamp skew in seconds.                              |

## Database (`cinema_api` — 19 tables)

`cinemas`, `screens`, `seats`, `users`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`, `genres`, `movies`, `movie_genres`, `pricing_rules`, `holidays`, `concession_items`, `showtimes`, `seat_holds`, `bookings`, `booking_seats`, `booking_concessions`, `processed_webhook_events` (see [`src/db/README.md`](./src/db/README.md)).

## Scripts

```bash
npm run typecheck -w @ctbs/api
npm run build -w @ctbs/api
npm run start -w @ctbs/api
npm run generate:openapi -w @ctbs/api
npm test -w @ctbs/api
npm run db:migrate -w @ctbs/api
npm run db:seed -w @ctbs/api
npm run db:rollback -w @ctbs/api
```

> **OpenAPI Sync:** `services/api/openapi.yaml` is generated automatically from `packages/shared/openapi.json` via `npm run generate:openapi -w @ctbs/api` (or `npm run generate:openapi` from the repository root). Do not edit `services/api/openapi.yaml` manually.
