# `@ctbs/api` Routes

Express 5 HTTP route modules validated against `@ctbs/shared` Zod 4 schemas and matched to `services/api/openapi.yaml`.

## Modules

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
