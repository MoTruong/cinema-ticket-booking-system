# `@ctbs/payment`

Express 5 service for the project-only simulated payment lifecycle. It persists sessions in
`cinema_payment`, supports deterministic success/failure/cancellation, and sends an HMAC-signed
webhook to Core API. It does not process real money or collect card data.

## HTTP contract

| Method | Endpoint                          | Authentication                 | Purpose                                                                                               |
| ------ | --------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `GET`  | `/health`                         | Public                         | PostgreSQL health probe (`Cache-Control: no-store`)                                                   |
| `POST` | `/payments/sessions`              | `X-API-Key`, `Idempotency-Key` | Create an idempotent `PENDING` session (clamping optional `expiresAt` to `min(now + ttl, expiresAt)`) |
| `GET`  | `/payments/sessions/:id`          | `X-API-Key`                    | Read a session from Core API                                                                          |
| `POST` | `/payments/sessions/:id/checkout` | Per-session Bearer capability  | Simulate `SUCCESS`, `FAILED`, or `CANCELLED`                                                          |
| `POST` | `/payments/sessions/:id/refund`   | `X-API-Key`, `Idempotency-Key` | Refund a `SUCCESS` session to `REFUNDED` and emit `payment.refunded`                                  |

The trusted Core API supplies the immutable booking UUID, booking code, integer VND amount, and
currency. The SPA calls `/checkout` directly with the per-session bearer capability. Payment Service
allows only `PAYMENT_CHECKOUT_ORIGINS` and limits checkout to 20 requests per minute per client IP.
The browser never receives the S2S API key. Session creation returns a 256-bit checkout capability
derived with a dedicated HMAC secret and stores only its SHA-256 hash. Missing or incorrect
capabilities receive the same `404` response as an unknown payment to reduce ID enumeration.

Creation requires an 8–128 character `Idempotency-Key`. The database unique constraint makes
creation atomic. Repeating the same key and payload returns the original session and capability;
reusing the key with different booking/payment data returns `409`.

## State and persistence

```text
PENDING -> SUCCESS -> REFUNDED
PENDING -> FAILED
PENDING -> CANCELLED
PENDING -> EXPIRED
```

Terminal states cannot transition to a different outcome. A repeated checkout with the same outcome
returns the existing result without creating another event. The repository locks the payment row
with `SELECT FOR UPDATE`, performs a conditional `status = pending` update, and creates exactly one
`webhook_deliveries` row in the same PostgreSQL transaction. The transaction commits before HTTP
delivery starts; a Core API outage therefore cannot roll back a completed payment.

The service owns only these tables in `cinema_payment`:

- `payment_transactions`: booking reference, integer VND amount, state, idempotency fingerprint,
  hashed checkout capability, correlation request ID, expiry, and completion timestamps.
- `webhook_deliveries`: stable event UUID, immutable payload, destination, attempt count, delivery
  status, HTTP status, and a non-sensitive failure category.

There is no cross-database foreign key to Core API.

## Webhook contract

The fixed destination is `${API_SERVICE_URL}/api/v1/internal/webhooks/payment`; it cannot be supplied by an
HTTP caller. The JSON payload is built from the committed payment, serialized once, signed, and sent
as those exact bytes:

```json
{
  "eventId": "uuid",
  "eventType": "payment.succeeded",
  "transactionId": "uuid",
  "bookingId": "uuid",
  "bookingCode": "CNM-8X4K2P9Q",
  "amountVnd": 210000,
  "currency": "VND",
  "provider": "mock_gateway",
  "status": "succeeded",
  "occurredAt": "2026-12-11T10:00:00.000Z",
  "failureReason": null
}
```

| Header                | Value                                    |
| --------------------- | ---------------------------------------- |
| `Content-Type`        | `application/json`                       |
| `X-Webhook-Timestamp` | Unix epoch seconds                       |
| `X-Webhook-Event-Id`  | Stable logical event UUID                |
| `X-Webhook-Signature` | Lowercase HMAC-SHA256 hexadecimal digest |
| `X-Request-ID`        | Checkout request correlation ID          |

Signing bytes are the UTF-8 prefix `v1.<timestamp>.<eventId>.` followed immediately by the exact raw
body. HTTP calls use `AbortSignal.timeout` and default to 3 seconds. Success marks the outbox record
`delivered`; transient failures (`timeout`, `network`, `408`, `429`, `5xx`) mark it `failed` and
schedule `next_retry_at` with bounded exponential backoff up to `PAYMENT_WEBHOOK_MAX_ATTEMPTS`
(default `5`). The background retry sweeper (`startWebhookRetrySweeper`) consumes due outbox records
using `FOR UPDATE SKIP LOCKED` and reuses the stored `eventId` and payload; idempotent retries on
`checkout` and `refund` also re-dispatch undelivered webhooks.

The Core API webhook receiver is implemented at `POST /api/v1/internal/webhooks/payment`
(`services/api/src/routes/webhooks.ts`). It captures exact raw bytes, validates the ±5 minute
timestamp, verifies HMAC-SHA256 in constant time, atomically claims `eventId` in
`processed_webhook_events`, and applies idempotent booking state updates. The in-memory replay store
in this package remains suitable only for unit tests/single-process development.

## End-to-end sequence

```mermaid
sequenceDiagram
  autonumber
  participant C as Core API
  participant B as Browser
  participant P as Payment Service
  participant D as cinema_payment
  participant R as Core replay store

  C->>P: POST /payments/sessions + API key + idempotency key
  P->>P: Timing-safe API-key check and Zod validation
  P->>D: Insert PENDING payment and capability hash
  D-->>P: Commit
  P-->>C: Session + checkout capability
  C->>B: Session + checkout capability
  B->>P: Simulated checkout + capability + X-Request-ID
  P->>D: Lock PENDING row, set terminal state, insert event
  D-->>P: Commit payment and outbox event
  P->>P: Serialize once and sign timestamp + eventId + raw body
  P->>C: HMAC webhook + X-Request-ID (bounded timeout)
  alt Core API acknowledges
    C->>C: Verify timestamp and raw-body HMAC
    C->>R: Atomically claim eventId
    alt Duplicate event
      R-->>C: Already claimed
      C-->>P: Idempotent acknowledgement
    else New event
      R-->>C: Claimed
      C->>C: Idempotent booking update
      C-->>P: 2xx acknowledgement
      P->>D: Mark delivery delivered
    end
  else Timeout, network error, or non-2xx
    P->>D: Mark delivery failed; keep terminal payment
  end
```

## Configuration

| Variable                                  | Purpose                                                          | Default                        |
| ----------------------------------------- | ---------------------------------------------------------------- | ------------------------------ |
| `PAYMENT_DATABASE_URL`                    | Runtime `cinema_payment` connection                              | Required                       |
| `PAYMENT_TEST_DATABASE_URL`               | Isolated real PostgreSQL integration database                    | Required for integration tests |
| `INTERNAL_API_KEY`                        | Core-to-Payment credential, at least 16 visible ASCII characters | Required                       |
| `PAYMENT_WEBHOOK_SECRET`                  | Independent HMAC secret, at least 32 non-padding characters      | Required                       |
| `PAYMENT_CHECKOUT_TOKEN_SECRET`           | Independent checkout token HMAC secret, at least 32 characters   | Required                       |
| `PAYMENT_CHECKOUT_ORIGINS`                | Comma-separated allowed SPA origins for browser checkout         | `http://localhost:5173`        |
| `PAYMENT_CHECKOUT_RATE_LIMIT`             | Checkout requests allowed per client IP per minute               | `20`                           |
| `API_SERVICE_URL`                         | Fixed Core API base URL                                          | `http://api:3000`              |
| `PAYMENT_WEBHOOK_MAX_AGE_SECONDS`         | Receiver timestamp window                                        | `300`                          |
| `PAYMENT_WEBHOOK_TIMEOUT_MS`              | Outbound HTTP timeout, max 30 seconds                            | `3000`                         |
| `PAYMENT_WEBHOOK_RETRY_SWEEP_INTERVAL_MS` | Background webhook retry sweep interval (ms)                     | `10000`                        |
| `PAYMENT_WEBHOOK_MAX_ATTEMPTS`            | Maximum webhook delivery attempts (initial + retries)            | `5`                            |
| `PAYMENT_SESSION_TTL_SECONDS`             | Checkout capability lifetime ceiling                             | `900`                          |
| `PAYMENT_PORT`                            | Listener port                                                    | `3001`                         |
| `JSON_BODY_LIMIT`                         | Express request limit                                            | `100kb`                        |

Secrets have no insecure fallback and must be environment-specific. Logs redact recognized secret
fields, omit request/response bodies and headers, and never include the full HMAC signature.

## Run and test

From the repository root:

```bash
npm ci
npm run build --workspace @ctbs/payment
npm test --workspace @ctbs/payment
npm run test:integration --workspace @ctbs/payment
npm run lint:openapi
```

The integration command intentionally fails unless `PAYMENT_TEST_DATABASE_URL` points to a real,
isolated PostgreSQL database. With Docker running, `docker compose up --build -d --wait` runs
migrations before starting the service. Never use `docker compose down -v` when volumes must be
retained.

Known limitations: simulated payment gateway only (does not process real card/wallet charges). Dead-letter
alerting after exhausting `PAYMENT_WEBHOOK_MAX_ATTEMPTS` retries is logged for operator inspection.
