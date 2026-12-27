# `@ctbs/shared`

Shared package containing **Zod 4** validation schemas, TypeScript DTO types, and the automated **OpenAPI 3.1.0** generator (`@asteasolutions/zod-to-openapi` + Redocly CLI) shared between the Front-end SPA (`apps/web`) and Back-end services (`services/*`).

## Modules & Domains

- `src/zod.ts`: Bootstraps Zod 4 with `extendZodWithOpenApi(z)` once (`sideEffects` preserved).
- `src/schemas/common.ts`: Shared domain enums, primitives (`UuidSchema`, `EmailSchema`, `PhoneSchema`, `IsoDateSchema`, `IsoDateTimeSchema`, `VndAmountSchema`, `BookingCodeSchema`), pagination (`pageSize <= 100`), `ErrorResponseSchema`, and `HealthResponseSchema`.
- `src/schemas/auth.ts`: Registration, email verification, login, refresh token, password reset/change, profile update, `AuthUserSchema`, and admin user management (`AdminUserSchema`, `AdminUserListQuerySchema`, `CreateAdminUserRequestSchema`, `UpdateAdminUserRequestSchema`, enforcing `staff`/`manager` `cinemaId` scope and excluding `passwordHash`/`tokenHash`).
- `src/schemas/cinemas.ts`: Cinemas, screening rooms (`2D`/`3D`/`IMAX`), and seat map grid configuration (unique `seatCode` and `(gridRow, gridCol)`).
- `src/schemas/movies.ts`: Genres, movies, autocomplete suggestions, and whitelisted sort fields (`releaseDate`, `title`, `durationMinutes`, `createdAt`).
- `src/schemas/showtimes.ts`: Showtimes, live seat map availability/pricing, pricing rules matrix, and concession combos.
- `src/schemas/bookings.ts`: Seat holds (1–8 seats), `BookingShowtimeSummarySchema`, customer & guest checkout, masked public booking lookup, cancellation, QR ticket check-in, and showtime attendees list/summary.
- `src/schemas/reports.ts`: Revenue aggregation and showtime occupancy analytics.
- `src/schemas/internal.ts`: Internal S2S payment session, HMAC-signed payment webhook, and notification schemas.
- `src/openapi/`: Pure browser-safe `createOpenApiRegistry()` & `buildOpenApiDocument()` (`OpenApiGeneratorV31`), plus Node generator CLI (`src/openapi/generate.ts`) writing `packages/shared/openapi.json`.

## Usage

```ts
import { LoginRequestSchema, type LoginRequest, buildOpenApiDocument } from '@ctbs/shared';
```

- **Front-end (`apps/web`)**: Import Zod schemas for `react-hook-form` (`@hookform/resolvers/zod`) and inferred DTO types. No Node built-in modules (`node:fs`, `node:path`) are imported in the package entrypoint.
- **Back-end (`services/api`)**: Validate request payloads/queries with the same Zod schemas and serve `@ctbs/shared/openapi.json` (or `buildOpenApiDocument()`) at `/docs`.

## Scripts

```bash
# Typecheck and compile dist/
npm run typecheck -w @ctbs/shared
npm run build -w @ctbs/shared

# Regenerate packages/shared/openapi.json from Zod schemas
npm run openapi:generate -w @ctbs/shared

# Lint generated OpenAPI 3.1 spec with Redocly CLI
npm run openapi:lint -w @ctbs/shared

# Run Vitest unit tests
npm run test -w @ctbs/shared
```

> **OpenAPI Sync Rule:** Whenever any schema or route in `src/schemas/` or `src/openapi/registry.ts` changes, regenerate `openapi.json` and run `openapi:lint` and `npm test` before committing.
