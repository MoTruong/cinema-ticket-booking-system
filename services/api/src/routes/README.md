# `@ctbs/api` Routes

Express 5 HTTP route modules validated against `@ctbs/shared` Zod 4 schemas and matched to `services/api/openapi.yaml`.

## Modules

- `health.ts`: `GET /health` service & PostgreSQL readiness check.
- `share.ts`: `GET /share/movies/:idOrSlug` SSR Open Graph share page.
- `cinemas.ts`: `GET /api/v1/cinemas`, `GET /api/v1/cinemas/:cinemaId`, `GET /api/v1/cinemas/:cinemaId/screens`.
- `movies.ts`: `GET /api/v1/genres`, `GET /api/v1/movies`, `GET /api/v1/movies/autocomplete`, `GET /api/v1/movies/:movieId`.
- `showtimes.ts`: `GET /api/v1/showtimes`, `GET /api/v1/showtimes/:showtimeId`, `GET /api/v1/pricing-rules`, `GET /api/v1/concessions`.
- `public-catalog.ts`: `createPublicCatalogRouter` mounting all public read routers under `/api/v1`.
- `showtime-ops.ts`: `GET /api/v1/showtimes/:showtimeId/seats`, `POST /api/v1/showtimes`, `PATCH /api/v1/showtimes/:showtimeId/status` (`authenticate`, `authorize('manager', 'admin')`, `scopeToCinema`).
- `seat-holds.ts`: `POST /api/v1/seat-holds` (rate-limited, atomic hold, orphan/couple validation), `DELETE /api/v1/seat-holds/:holdToken`.
- `bookings.ts`: `POST /api/v1/bookings`, `GET /api/v1/bookings`, `POST /api/v1/bookings/lookup`, `GET /api/v1/bookings/:bookingCode`, `POST /api/v1/bookings/:bookingCode/cancel` (with rate limiting, anti-IDOR `404`, PII masking, and `Cache-Control: no-store`).
- `webhooks.ts`: `POST /api/v1/internal/webhooks/payment` (raw-body HMAC-SHA256 verification, 5m timestamp check, replay deduplication, QR ticket issuance, and Ed25519 notification dispatch).

## Tests

```bash
npm test -w @ctbs/api
```
