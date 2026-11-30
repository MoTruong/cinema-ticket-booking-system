# `@ctbs/shared`

Shared package containing Zod 4 schemas, DTO types, and OpenAPI 3.1 generator shared between Front-end (`apps/web`) and Back-end services (`services/*`).

## Scope

- Shared validation schemas (`zod` 4)
- TypeScript DTO types & error contracts
- OpenAPI 3.1 specification generation (`zod-to-openapi` + Redocly lint)

## Scripts

```bash
npm run typecheck -w @ctbs/shared
npm run build -w @ctbs/shared
```

> Status: Workspace initialized. Zod schemas and OpenAPI 3.1 generation will be added in Sprint 1 (`feat/shared-zod-openapi`).
