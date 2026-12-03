# `@ctbs/api`

Core back-end service for Cinema Ticket Booking System (Node.js 22, Express 5, PostgreSQL 17, Knex 3).

## HTTP Middleware Stack

- **Env validation (fail-fast)**: `parseApiEnv` validates `API_PORT`, `LOG_LEVEL`, `CORS_ORIGIN` (disallows `*`), `JSON_BODY_LIMIT`, `RATE_LIMIT_*`, and `TRUST_PROXY` with Zod 4 on startup.
- **Structured logging & correlation**: `pino` + `pino-http` JSON logs with `X-Request-Id` propagation and redaction for `authorization`, `cookie`, `x-api-key`, `password`, `token`, and `secret` fields.
- **Security & DoS protection**: `helmet` (strict CSP on API routes, Swagger-compatible CSP on `/docs`), strict `cors` allowlist with `credentials: true`, `compression`, `cookie-parser`, JSON body limit (`413 PAYLOAD_TOO_LARGE`), `express-rate-limit` (`429 RATE_LIMIT_EXCEEDED`, skipping `/health`), and a global error handler (`400`/`404`/`500` without stack trace leaks).

## Endpoints

| Method | Path                 | Description                                                                                                   |
| ------ | -------------------- | ------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/health`            | Readiness probe checking process uptime and PostgreSQL `SELECT 1` (`200` / `503`, `Cache-Control: no-store`). |
| `GET`  | `/docs`              | Swagger UI rendering the OpenAPI 3.1 specification.                                                           |
| `GET`  | `/docs/openapi.json` | Raw OpenAPI 3.1 JSON specification.                                                                           |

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
npm start -w @ctbs/api
npm test -w @ctbs/api
npm run db:migrate -w @ctbs/api
npm run db:seed -w @ctbs/api
npm run db:rollback -w @ctbs/api
```
