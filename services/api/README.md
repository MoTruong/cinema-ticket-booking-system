# `@ctbs/api`

Core back-end service for Cinema Ticket Booking System (Node.js 22, Express 5, PostgreSQL 17, Knex 3).

## Scope

- Auth & RBAC (`guest`, `customer`, `staff`, `manager`, `admin`) — see [`docs/auth-rbac-architecture.md`](../../docs/auth-rbac-architecture.md)
- Cinemas, rooms, seats, genres, movies, pricing, combos, showtimes
- Seat hold & booking lifecycle, ticket check-in, reports
- Swagger UI (OpenAPI 3.1) & SSR share page

## HTTP Middleware Stack

- **Env validation (fail-fast)**: `parseApiEnv` validates `API_PORT`, `LOG_LEVEL`, `CORS_ORIGIN` (disallows `*`), `JSON_BODY_LIMIT`, `RATE_LIMIT_*`, and `TRUST_PROXY` with Zod 4 on startup.
- **Structured logging & correlation**: `pino` + `pino-http` JSON logs with `X-Request-Id` propagation and redaction for `authorization`, `cookie`, `x-api-key`, `password`, `token`, and `secret` fields.
- **Security & DoS protection**: `helmet` (strict CSP on API routes, Swagger-compatible CSP on `/docs`), strict `cors` allowlist with `credentials: true`, `compression`, `cookie-parser`, JSON body limit (`413 PAYLOAD_TOO_LARGE`), `express-rate-limit` (`429 RATE_LIMIT_EXCEEDED`, skipping `/health`), and a global error handler (`400`/`404`/`500` without stack trace leaks).

## Modules

- [`src/db/README.md`](./src/db/README.md): Knex 3 configuration, migrations (19 tables in `cinema_api`), and idempotent seeds.
- [`src/auth/README.md`](./src/auth/README.md): JWT 15m (`HS256` via `jose`), fail-fast auth configuration, refresh token rotation & reuse detection primitives.
- [`src/middlewares/README.md`](./src/middlewares/README.md): Express 5 `authenticate`, `authorize`, `scopeToCinema`, and `verifyCookieOrigin` middlewares.
- [`src/repositories/README.md`](./src/repositories/README.md): Parameterized Knex repositories for public catalog/showtime queries, seat maps, atomic seat holds, showtime lifecycle operations, bookings, and payment webhooks.
- [`src/routes/README.md`](./src/routes/README.md): Express 5 routers for health, SSR share links, public catalog/showtime read APIs, seat holds, showtime operations, bookings, and internal S2S webhooks.

## Endpoints

| Method   | Path                                   | Description                                                                                                         |
| -------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/health`                              | Readiness probe checking process uptime and PostgreSQL `SELECT 1` (`200` / `503`, `Cache-Control: no-store`).       |
| `GET`    | `/docs`                                | Swagger UI rendering the OpenAPI 3.1 specification (auto-loaded from `@ctbs/shared/openapi.json` if present).       |
| `GET`    | `/docs/openapi.json`                   | Raw OpenAPI 3.1 JSON specification.                                                                                 |
| `GET`    | `/share/movies/:idOrSlug`              | SSR HTML5 share page with Open Graph tags and strict XSS escaping for link previews.                                |
| `GET`    | `/api/v1/cinemas`                      | Paginated list of cinemas filtered by `city`, `isActive`, or `q`.                                                   |
| `GET`    | `/api/v1/cinemas/:cinemaId`            | Cinema details by UUID (`404` if not found).                                                                        |
| `GET`    | `/api/v1/cinemas/:cinemaId/screens`    | Screens belonging to a cinema (`404` if cinema not found).                                                          |
| `GET`    | `/api/v1/genres`                       | List all movie genres.                                                                                              |
| `GET`    | `/api/v1/movies`                       | Paginated movies filtered by `status`, `genreId`, `q` with whitelisted `sortBy`/`sortOrder`.                        |
| `GET`    | `/api/v1/movies/autocomplete`          | Lightweight movie suggestions ranked by prefix match and release status (`limit <= 20`).                            |
| `GET`    | `/api/v1/movies/:movieId`              | Movie details with linked genres (`404` if not found).                                                              |
| `GET`    | `/api/v1/showtimes`                    | Paginated showtimes filtered by `cinemaId`, `movieId`, `date` (VN), `format`, `timeSlot`, `status`, `minPriceVnd`.  |
| `GET`    | `/api/v1/showtimes/:showtimeId`        | Showtime details with movie/cinema/screen names and `minPriceVnd` (`404` if not found).                             |
| `GET`    | `/api/v1/showtimes/:showtimeId/seats`  | Real-time seat map, availability (`available`/`held`/`booked`), and VND prices (`Cache-Control: no-store`).         |
| `POST`   | `/api/v1/showtimes`                    | Schedule non-overlapping showtime (`manager`/`admin` + `scopeToCinema`, `409` on overlap).                          |
| `PATCH`  | `/api/v1/showtimes/:showtimeId/status` | Transition showtime lifecycle status (`manager`/`admin` + `scopeToCinema`).                                         |
| `POST`   | `/api/v1/seat-holds`                   | Atomically hold 1–8 seats (`409` conflict, `422` orphan/couple violation, `429` rate/anti-ghost limit).             |
| `DELETE` | `/api/v1/seat-holds/:holdToken`        | Release active held seats for a hold session token.                                                                 |
| `POST`   | `/api/v1/bookings`                     | Convert active seat holds into `pending_payment` booking and create Payment Service session (`201`, rate-limited).  |
| `GET`    | `/api/v1/bookings`                     | List bookings (`customer` own history, `staff`/`manager` scoped to cinema, `admin` all, paginated).                 |
| `POST`   | `/api/v1/bookings/lookup`              | Public guest ticket lookup by `bookingCode` with masked PII (`404` if not found, rate-limited).                     |
| `GET`    | `/api/v1/bookings/:bookingCode`        | Full booking detail with anti-IDOR ownership/cinema-scope check (`404` for non-owners).                             |
| `POST`   | `/api/v1/bookings/:bookingCode/cancel` | Cancel eligible booking (`customer`/`manager`/`admin` or guest with `guestManageToken`) and release seats.          |
| `POST`   | `/api/v1/internal/webhooks/payment`    | Verify HMAC-SHA256 + 5m timestamp + `processed_webhook_events` replay store, confirm/cancel booking & send QR mail. |
| `GET`    | `/api/v1/pricing-rules`                | Active pricing rules matrix (optionally filtered by `cinemaId`, including chain-wide defaults).                     |
| `GET`    | `/api/v1/concessions`                  | Active popcorn/drink combos (optionally filtered by `cinemaId`, including chain-wide items).                        |

## Environment Variables

| Variable                          | Default                 | Description                                                                 |
| --------------------------------- | ----------------------- | --------------------------------------------------------------------------- |
| `NODE_ENV`                        | `development`           | Runtime mode (`development`, `test`, `production`).                         |
| `API_PORT`                        | `3000`                  | HTTP listen port (`1`–`65535`).                                             |
| `LOG_LEVEL`                       | `info`                  | Pino log level (`fatal`..`silent`).                                         |
| `CORS_ORIGIN`                     | _(required)_            | Comma-separated allowed origins (no `*` allowed).                           |
| `JSON_BODY_LIMIT`                 | `100kb`                 | Maximum JSON/urlencoded request body size.                                  |
| `RATE_LIMIT_WINDOW_MS`            | `900000`                | Global rate-limit window in milliseconds.                                   |
| `RATE_LIMIT_MAX`                  | `300`                   | Maximum requests per window per IP.                                         |
| `TRUST_PROXY`                     | `false`                 | Express `trust proxy` setting (`false`, `true`, or hop count).              |
| `OPENAPI_SPEC_PATH`               | _(optional)_            | Custom path to an OpenAPI 3.1 JSON file.                                    |
| `API_DATABASE_URL`                | _(required at runtime)_ | PostgreSQL 17 connection string (see [`.env.example`](../../.env.example)). |
| `SEAT_HOLD_TTL_SECONDS`           | `600`                   | Temporary seat hold TTL in seconds (10 minutes default).                    |
| `SEAT_HOLD_RATE_LIMIT_WINDOW_MS`  | `60000`                 | Seat-hold route rate-limit window in milliseconds.                          |
| `SEAT_HOLD_RATE_LIMIT_MAX`        | `20`                    | Maximum `POST /api/v1/seat-holds` requests per window per IP.               |
| `SEAT_HOLD_MAX_ACTIVE_PER_USER`   | `8`                     | Maximum active held seats across shows per authenticated user.              |
| `SEAT_HOLD_MAX_ACTIVE_PER_IP`     | `16`                    | Maximum active held seats across shows per guest IP address.                |
| `BOOKING_CANCEL_MIN_HOURS`        | `2`                     | Minimum hours before showtime to allow cancelling a `confirmed` booking.    |
| `PAYMENT_SERVICE_URL`             | _(required at runtime)_ | Internal base URL for `@ctbs/payment` (e.g. `http://payment:3001`).         |
| `PAYMENT_PUBLIC_URL`              | `PAYMENT_SERVICE_URL`   | Browser-reachable base URL used to construct returned `paymentUrl`.         |
| `INTERNAL_API_KEY`                | _(required at runtime)_ | S2S API key sent to `@ctbs/payment` (`X-API-Key`).                          |
| `PAYMENT_WEBHOOK_SECRET`          | _(required at runtime)_ | HMAC-SHA256 secret (>= 32 chars) verifying incoming payment webhooks.       |
| `PAYMENT_WEBHOOK_MAX_AGE_SECONDS` | `300`                   | Maximum allowed webhook timestamp skew in seconds.                          |
| `NOTIFICATION_SERVICE_URL`        | _(required at runtime)_ | Internal base URL for `@ctbs/notification`.                                 |
| `SERVICE_TOKEN_PRIVATE_KEY`       | _(required at runtime)_ | Ed25519 PKCS8 private PEM for signing short-lived S2S notification JWTs.    |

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
