# `@ctbs/api` Routes

Express 5 HTTP route modules validated against `@ctbs/shared` Zod 4 schemas and matched to `services/api/openapi.yaml`.

## Modules

- `admin-catalog.ts`: `createAdminCatalogRouter` — RBAC-guarded (`authenticate` + `authorize('admin')`) endpoints: `POST /api/v1/cinemas`, `PATCH /api/v1/cinemas/:cinemaId`, `POST /api/v1/cinemas/:cinemaId/screens`, `GET /api/v1/screens/:screenId/seats`, `PUT /api/v1/screens/:screenId/seats`, `POST /api/v1/genres`, `POST /api/v1/movies`, `PATCH /api/v1/movies/:movieId`, `POST /api/v1/pricing-rules`, `POST /api/v1/concessions`.
- `admin-users.ts`: `createAdminUsersRouter` — RBAC-guarded (`authenticate` + `authorize('admin')`, `Cache-Control: no-store`) endpoints: `GET /api/v1/users`, `POST /api/v1/users`, `GET /api/v1/users/:userId`, `PATCH /api/v1/users/:userId`.
- `health.ts`: `GET /health` service & PostgreSQL readiness check.
- `share.ts`: `GET /share/movies/:idOrSlug` and `GET /share/showtimes/:showtimeId` SSR Open Graph share pages backed by PostgreSQL (`createKnexShareRepository`), `Asia/Ho_Chi_Minh` time/date & VND formatting, canonical `API_PUBLIC_URL` (`public` cache vs `private` + `Vary: Host` fallback), strict XSS escaping, and `404` HTML fallback.
- `auth.ts`: `createAuthRouter` mounting `/api/v1/auth/*` (`register`, `verify-email`, `login`, `refresh`, `logout`, `forgot-password`, `reset-password`, `GET/PATCH /me`, `change-password`) with `Cache-Control: no-store`, `verifyCookieOrigin` CSRF checks, and route-level rate limiting.
- `cinemas.ts`: `GET /api/v1/cinemas`, `GET /api/v1/cinemas/:cinemaId`, `GET /api/v1/cinemas/:cinemaId/screens`.
- `movies.ts`: `GET /api/v1/genres`, `GET /api/v1/movies`, `GET /api/v1/movies/autocomplete`, `GET /api/v1/movies/:movieId`.
- `showtimes.ts`: `GET /api/v1/showtimes`, `GET /api/v1/showtimes/:showtimeId`, `GET /api/v1/pricing-rules`, `GET /api/v1/concessions`.
- `public-catalog.ts`: `createPublicCatalogRouter` mounting all public read routers under `/api/v1`.
- `showtime-ops.ts`: `GET /api/v1/showtimes/:showtimeId/seats`, `GET /api/v1/showtimes/:showtimeId/attendees` (`authenticate`, `authorize('staff', 'manager', 'admin')`, `scopeToCinema`), `POST /api/v1/showtimes`, `PATCH /api/v1/showtimes/:showtimeId/status` (`authenticate`, `authorize('manager', 'admin')`, `scopeToCinema`).
- `seat-holds.ts`: `POST /api/v1/seat-holds` (rate-limited, atomic hold, orphan/couple validation), `DELETE /api/v1/seat-holds/:holdToken`.
- `bookings.ts`: `POST /api/v1/bookings`, `GET /api/v1/bookings`, `POST /api/v1/bookings/lookup`, `GET /api/v1/bookings/:bookingCode`, `POST /api/v1/bookings/:bookingCode/cancel` (embedding batched `showtime` summary, with rate limiting, anti-IDOR `404`, PII masking, `canManage`-gated entry QR visibility, checkout + expiring email guest token support, and `Cache-Control: no-store`).
- `tickets.ts`: `POST /api/v1/tickets/check-in` (rate-limited, `authenticate`, `authorize('staff', 'manager', 'admin')`, `scopeToCinema`, single-use e-ticket QR check-in, `Cache-Control: no-store`).
- `reports.ts`: `createReportsRouter` — `GET /api/v1/reports/revenue` (`authenticate`, `authorize('manager', 'admin')`, `scopeToCinema` scoped to `req.query.cinemaId`, `Cache-Control: no-store`). Note: `GET /api/v1/reports/occupancy` is declared in OpenAPI 3.1 and pending implementation in **S3-14** (PR #62 — TV4-Tuấn).
- `webhooks.ts`: `POST /api/v1/internal/webhooks/payment` (raw-body HMAC-SHA256 verification, 5m timestamp check, replay deduplication, opaque per-seat `TKT-...` QR issuance, expiring guest manage link/token for guests only, and Ed25519 notification dispatch).

## Related Tables (`cinema_api` — 19 tables)

- Auth: `users`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`
- Public & Admin Catalog: `cinemas`, `screens`, `seats`, `genres`, `movies`, `movie_genres`, `pricing_rules`, `holidays`, `concession_items`
- Showtimes & Seat Holds: `showtimes`, `seat_holds`
- Bookings, Tickets, Webhooks & Reports: `bookings`, `booking_seats`, `booking_concessions`, `processed_webhook_events`

## Tests

```bash
npm test -w @ctbs/api
```
