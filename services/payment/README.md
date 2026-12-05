# `@ctbs/payment`

Express 5 service foundation for payment work in the Cinema Ticket Booking System. This task
implements service health, structured logging, reusable S2S API-key authentication, and webhook
HMAC/replay-security helpers. It does **not** implement payment transactions, providers, or a
Core API webhook receiver.

## Current scope and layout

| Path                        | Responsibility                                                        |
| --------------------------- | --------------------------------------------------------------------- |
| `src/app.ts`                | Side-effect-free Express application factory                          |
| `src/server.ts`             | Validated startup, PostgreSQL probe, HTTP listener, graceful shutdown |
| `src/config/env.ts`         | Zod environment validation                                            |
| `src/logger.ts`             | Pino JSON logging, request IDs, secret redaction                      |
| `src/middleware/api-key.ts` | Timing-safe `X-API-Key` middleware                                    |
| `src/security/`             | Timestamp, HMAC, and replay-store primitives                          |
| `src/routes/health.ts`      | Public `GET /health` route                                            |
| `tests/`                    | Vitest and Supertest coverage                                         |

`GET /health` is public because Docker Compose uses it. It returns `200` with
`{"status":"ok","service":"@ctbs/payment"}` when PostgreSQL is reachable, otherwise `503`.

## Install and run

Node.js 22+ and npm 10+ are required. From the repository root:

```bash
npm ci
npm run build --workspace @ctbs/payment
npm run start --workspace @ctbs/payment
```

The standalone process binds `0.0.0.0:$PAYMENT_PORT`. It validates secrets before creating the
database client or opening the HTTP listener.

For the complete local stack, copy `.env.example` to `.env`, replace all local placeholders, then:

```bash
docker compose up --build -d --wait
curl --fail http://localhost:3001/health
```

Do not run `docker compose down -v` when database volumes must be retained.

## Environment

| Variable                          | Purpose                                                | Default               |
| --------------------------------- | ------------------------------------------------------ | --------------------- |
| `NODE_ENV`                        | `development`, `test`, or `production`                 | `development`         |
| `PAYMENT_PORT`                    | HTTP port                                              | `3001`                |
| `LOG_LEVEL`                       | Pino level                                             | `info`                |
| `JSON_BODY_LIMIT`                 | Express body limit                                     | `100kb`               |
| `PAYMENT_DATABASE_URL`            | Payment database URL                                   | required outside test |
| `PAYMENT_TEST_DATABASE_URL`       | Isolated test database URL                             | required for DB tests |
| `INTERNAL_API_KEY`                | Core API to Payment credential (minimum 16 characters) | required              |
| `PAYMENT_WEBHOOK_SECRET`          | Independent HMAC secret (minimum 32 characters)        | required              |
| `PAYMENT_WEBHOOK_MAX_AGE_SECONDS` | Allowed past/future clock skew                         | `300`                 |

API key and webhook secret must be independent, environment-specific secrets. There are no
fallback secrets. Examples in `.env.example` are non-sensitive placeholders only.

## S2S security contract

### API key

Future protected payment routes should mount `createApiKeyMiddleware(env.internalApiKey)`.
The middleware reads exactly one `X-API-Key` header containing visible ASCII without commas or whitespace, hashes both supplied and expected
values with SHA-256, then uses `crypto.timingSafeEqual` on equal-length digests. Missing, malformed,
duplicate, short, long, or incorrect values all receive the same `401` response and are never logged.
`/health` is intentionally outside this middleware.

### HMAC webhook signing

| Item               | Contract                                                                 |
| ------------------ | ------------------------------------------------------------------------ |
| Headers            | `X-Webhook-Timestamp`, `X-Webhook-Event-Id`, `X-Webhook-Signature`       |
| Algorithm          | HMAC-SHA256                                                              |
| Signature encoding | 64-character hexadecimal string                                          |
| Timestamp          | Unix epoch **seconds**                                                   |
| Allowed window     | `abs(now - timestamp) <= maxAge`; both boundaries are inclusive          |
| Event ID           | UUID                                                                     |
| Signing bytes      | UTF-8 `v1.<timestamp>.<eventId>.` followed immediately by raw body bytes |

Use the exact serialized bytes for both `signWebhook` and the HTTP request. A receiver must capture
the raw body before JSON parsing and must not recreate it with `JSON.stringify`, because whitespace,
Unicode encoding, or property ordering changes invalidate the signature.

`verifyWebhookSignature` validates timestamp, UUID, raw bytes, signature encoding, and the
timing-safe digest. `verifyWebhook` then claims the lowercase UUID through a `ReplayStore`; invalid HMAC or
timestamp input is never claimed, and store failures fail closed.

The supplied `InMemoryReplayStore` performs atomic claim operations inside one Node.js process and
removes an ID only after `eventTimestamp + maxAgeSeconds`. It holds up to 10,000 live claims by
default and fails closed at capacity until claims expire. It is suitable for deterministic tests and
single-process development only. It does not survive restarts and does not coordinate replicas.
Production webhook work needs persistent storage (for example PostgreSQL with a unique constraint
and transaction). Replay protection is distinct from business idempotency: after a security claim,
booking updates still need their own idempotent processing/retry design.

## Logging

Pino emits structured JSON with service name, request ID, method, path, status, and response time.
A valid incoming `X-Request-Id` is propagated; otherwise a UUID is generated. HTTP logs omit
headers, query strings and bodies. Unexpected failures use generic log messages without the raw
exception. Pino also redacts known secret fields in explicitly logged structured data.

## Tests

```bash
npm test --workspace @ctbs/payment
npm run typecheck --workspace @ctbs/payment
npm run build --workspace @ctbs/payment
npm run lint:openapi
```

## S2S payment/webhook sequence

Solid steps labelled `skeleton` are implemented as reusable foundations here. Payment processing,
HTTP payment routes, Core API webhook receiving, booking updates, persistence, and retry delivery are
future business work.

```mermaid
sequenceDiagram
  autonumber
  participant C as Core API
  participant P as Payment Service
  participant R as Persistent Replay Store (future)

  C->>P: Payment request + X-API-Key (future route)
  P->>P: Timing-safe API-key verification (skeleton)
  alt Invalid API key
    P-->>C: 401 Invalid service credentials
  else Valid API key
    P->>P: Process payment (future)
    P->>P: Create Unix timestamp + UUID eventId (future caller)
    P->>P: HMAC-SHA256 exact raw payload (skeleton helper)
    P->>C: Webhook + timestamp/eventId/signature (future transport)
    C->>C: Validate timestamp window (future integration; skeleton helper reusable)
    alt Expired timestamp
      C-->>P: 401
    else Timestamp valid
      C->>C: Verify raw-body HMAC (future integration; skeleton helper reusable)
      alt Invalid HMAC
        C-->>P: 401
      else Valid HMAC
        C->>R: Atomically claim eventId (persistent implementation future)
        alt Duplicate eventId
          R-->>C: Already claimed
          C-->>P: Duplicate acknowledgement/rejection policy (future)
        else New eventId
          R-->>C: Claimed
          C->>C: Idempotent booking update (future)
          alt Processing succeeds
            C-->>P: Acknowledgement
          else Processing fails
            C-->>P: Retryable failure
            P->>C: Retry same signed event (future policy)
          end
        end
      end
    end
  end
```

Future tasks will add simulated payment business endpoints, persistent delivery/replay semantics,
Core API receiver integration, booking idempotency, and retry policy. This skeleton is not described
as production-grade end-to-end webhook security until those pieces exist.
