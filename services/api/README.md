# `@ctbs/api`

Core back-end service for Cinema Ticket Booking System (Node.js 22, Express 5, PostgreSQL 17, Knex 3).

## Scope

- Auth & RBAC (`guest`, `customer`, `staff`, `manager`, `admin`) — see [`docs/auth-rbac-architecture.md`](../../docs/auth-rbac-architecture.md)
- Cinemas, rooms, seats, genres, movies, pricing, combos, showtimes
- Seat hold & booking lifecycle, ticket check-in, reports
- Swagger UI (OpenAPI 3.1) & SSR share page

## Modules

- [`src/db/README.md`](./src/db/README.md): Knex 3 configuration, migrations (19 tables in `cinema_api`), and idempotent seeds.
- [`src/auth/README.md`](./src/auth/README.md): JWT 15m (`HS256` via `jose`), fail-fast auth configuration, refresh token rotation & reuse detection primitives.
- [`src/middlewares/README.md`](./src/middlewares/README.md): Express 5 `authenticate`, `authorize`, `scopeToCinema`, and `verifyCookieOrigin` middlewares.

## Endpoints & Tables

- **Database (`cinema_api` — 19 tables)**: `cinemas`, `screens`, `seats`, `users`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`, `genres`, `movies`, `movie_genres`, `pricing_rules`, `holidays`, `concession_items`, `showtimes`, `seat_holds`, `bookings`, `booking_seats`, `booking_concessions`, `processed_webhook_events` (xem chi tiết tại [`src/db/README.md`](./src/db/README.md)).
- **REST Endpoints**: Khung Auth & RBAC middleware đã sẵn sàng; các route Express 5 chi tiết sẽ được lắp ghép cùng đặc tả OpenAPI 3.1 ở các task tiếp theo.

## Scripts

```bash
npm run typecheck -w @ctbs/api
npm run build -w @ctbs/api
npm test -w @ctbs/api
npm run db:migrate -w @ctbs/api
npm run db:seed -w @ctbs/api
npm run db:rollback -w @ctbs/api
```
