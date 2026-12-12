# `@ctbs/api` Routes

Express 5 HTTP route modules validated against `@ctbs/shared` Zod 4 schemas and matched to `services/api/openapi.yaml`.

## Modules

- `admin-catalog.ts`: `createAdminCatalogRouter` — RBAC-guarded (`authenticate` + `authorize('admin')`) endpoints: `POST /api/v1/cinemas`, `PATCH /api/v1/cinemas/:cinemaId`, `POST /api/v1/cinemas/:cinemaId/screens`, `PUT /api/v1/screens/:screenId/seats`, `POST /api/v1/genres`, `POST /api/v1/movies`, `PATCH /api/v1/movies/:movieId`, `POST /api/v1/pricing-rules`, `POST /api/v1/concessions`.
- `health.ts`: `GET /health` service & PostgreSQL readiness check.
- `share.ts`: `GET /share/movies/:idOrSlug` SSR Open Graph share page.
- `cinemas.ts`: `GET /api/v1/cinemas`, `GET /api/v1/cinemas/:cinemaId`, `GET /api/v1/cinemas/:cinemaId/screens`.
- `movies.ts`: `GET /api/v1/genres`, `GET /api/v1/movies`, `GET /api/v1/movies/autocomplete`, `GET /api/v1/movies/:movieId`.
- `showtimes.ts`: `GET /api/v1/showtimes`, `GET /api/v1/showtimes/:showtimeId`, `GET /api/v1/pricing-rules`, `GET /api/v1/concessions`.
- `public-catalog.ts`: `createPublicCatalogRouter` mounting all public read routers under `/api/v1`.

## Tests

```bash
npm test -w @ctbs/api
```
