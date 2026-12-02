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

Business endpoints, tables, migrations, and tests will be added in their dedicated tasks.

## Scripts

```bash
npm run typecheck -w @ctbs/api
npm run build -w @ctbs/api
npm run start -w @ctbs/api
```
