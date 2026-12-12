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
- [`src/repositories/README.md`](./src/repositories/README.md): Parameterized Knex repositories with whitelisted sort columns, N+1 batching, and transactional admin CRUD writes.
- [`src/routes/README.md`](./src/routes/README.md): Express 5 routers for health, SSR share links, public catalog/showtime read APIs, and RBAC-protected admin catalog CRUD APIs.

## Endpoints

| Method  | Path                                | Description                                                                                                           |
| ------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/health`                           | Readiness probe checking process uptime and PostgreSQL `SELECT 1` (`200` / `503`, `Cache-Control: no-store`).         |
| `GET`   | `/docs`                             | Swagger UI rendering the OpenAPI 3.1 specification (auto-loaded from `@ctbs/shared/openapi.json` if present).         |
| `GET`   | `/docs/openapi.json`                | Raw OpenAPI 3.1 JSON specification.                                                                                   |
| `GET`   | `/share/movies/:idOrSlug`           | SSR HTML5 share page with Open Graph tags and strict XSS escaping for link previews.                                  |
| `GET`   | `/api/v1/cinemas`                   | Paginated list of cinemas filtered by `city`, `isActive`, or `q`.                                                     |
| `POST`  | `/api/v1/cinemas`                   | `[admin]` Create a cinema (`201`, `409` on duplicate slug).                                                           |
| `GET`   | `/api/v1/cinemas/:cinemaId`         | Cinema details by UUID (`404` if not found).                                                                          |
| `PATCH` | `/api/v1/cinemas/:cinemaId`         | `[admin]` Update cinema attributes (`200`, `404` if not found, `409` on duplicate slug).                              |
| `GET`   | `/api/v1/cinemas/:cinemaId/screens` | Screens belonging to a cinema (`404` if cinema not found).                                                            |
| `POST`  | `/api/v1/cinemas/:cinemaId/screens` | `[admin]` Add a screen to a cinema (`201`, `404` if cinema not found, `409` on duplicate screen name).                |
| `PUT`   | `/api/v1/screens/:screenId/seats`   | `[admin]` Replace a screen seat layout (`standard`, `vip`, `couple`) inside a transaction (`200`, `400`/`404`/`409`). |
| `GET`   | `/api/v1/genres`                    | List all movie genres.                                                                                                |
| `POST`  | `/api/v1/genres`                    | `[admin]` Create a movie genre (`201`, `409` on duplicate name/slug).                                                 |
| `GET`   | `/api/v1/movies`                    | Paginated movies filtered by `status`, `genreId`, `q` with whitelisted `sortBy`/`sortOrder`.                          |
| `GET`   | `/api/v1/movies/autocomplete`       | Lightweight movie suggestions ranked by prefix match and release status (`limit <= 20`).                              |
| `GET`   | `/api/v1/movies/:movieId`           | Movie details with linked genres (`404` if not found).                                                                |
| `POST`  | `/api/v1/movies`                    | `[admin]` Create a movie and assign genre relations in a transaction (`201`, `400` unknown genre, `409` slug).        |
| `PATCH` | `/api/v1/movies/:movieId`           | `[admin]` Update a movie and optionally replace its genres (`200`, `400`/`404`/`409`).                                |
| `GET`   | `/api/v1/showtimes`                 | Paginated showtimes filtered by `cinemaId`, `movieId`, `date` (VN), `format`, `timeSlot`, `status`, `minPriceVnd`.    |
| `GET`   | `/api/v1/showtimes/:showtimeId`     | Showtime details with movie/cinema/screen names and `minPriceVnd` (`404` if not found).                               |
| `GET`   | `/api/v1/pricing-rules`             | Active pricing rules matrix (optionally filtered by `cinemaId`, including chain-wide defaults).                       |
| `POST`  | `/api/v1/pricing-rules`             | `[admin]` Create a pricing rule (`201`, `404` if specified `cinemaId` does not exist).                                |
| `GET`   | `/api/v1/concessions`               | Active popcorn/drink combos (optionally filtered by `cinemaId`, including chain-wide items).                          |
| `POST`  | `/api/v1/concessions`               | `[admin]` Create a concession combo (`201`, `404` if specified `cinemaId` does not exist).                            |

## Environment Variables

| Variable               | Default                 | Description                                                                 |
| ---------------------- | ----------------------- | --------------------------------------------------------------------------- |
| `NODE_ENV`             | `development`           | Runtime mode (`development`, `test`, `production`).                         |
| `API_PORT`             | `3000`                  | HTTP listen port (`1`–`65535`).                                             |
| `LOG_LEVEL`            | `info`                  | Pino log level (`fatal`..`silent`).                                         |
| `CORS_ORIGIN`          | _(required)_            | Comma-separated allowed origins (no `*` allowed).                           |
| `JSON_BODY_LIMIT`      | `100kb`                 | Maximum JSON/urlencoded request body size.                                  |
| `RATE_LIMIT_WINDOW_MS` | `900000`                | Global rate-limit window in milliseconds.                                   |
| `RATE_LIMIT_MAX`       | `300`                   | Maximum requests per window per IP.                                         |
| `TRUST_PROXY`          | `false`                 | Express `trust proxy` setting (`false`, `true`, or hop count).              |
| `OPENAPI_SPEC_PATH`    | _(optional)_            | Custom path to an OpenAPI 3.1 JSON file.                                    |
| `API_DATABASE_URL`     | _(required at runtime)_ | PostgreSQL 17 connection string (see [`.env.example`](../../.env.example)). |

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
