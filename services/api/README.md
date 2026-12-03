# `@ctbs/api`

Core back-end service for Cinema Ticket Booking System (Node.js 22, Express 5, PostgreSQL 17, Knex 3).

## Scope

- Auth & RBAC (`guest`, `customer`, `staff`, `manager`, `admin`)
- Cinemas, rooms, seats, genres, movies, pricing, combos, showtimes
- Seat hold & booking lifecycle, ticket check-in, reports
- Swagger UI (OpenAPI 3.1) & SSR share page

## Endpoints & Tables

| Method | Endpoint  | Purpose                               |
| ------ | --------- | ------------------------------------- |
| GET    | `/health` | Check process and API database access |

The Core API owns `cinema_api`. See the [database module](./src/db/README.md)
for tables, migrations, and seed data.

## Scripts

```bash
npm run typecheck -w @ctbs/api
npm run build -w @ctbs/api
npm run start -w @ctbs/api
npm test -w @ctbs/api
npm run db:migrate -w @ctbs/api
npm run db:seed -w @ctbs/api
npm run db:rollback -w @ctbs/api
```
