# `@ctbs/notification`

Notification Service provides the email delivery (SMTP by default, or Mailtrap Sandbox HTTPS API
via `EMAIL_TRANSPORT=mailtrap_sandbox`, port 443, PR #54), QR, and service authentication groundwork
for the cinema SOA. Core API owns the business workflows and signs service tokens. Notification
verifies those tokens with a public key and owns its PostgreSQL database. See
[database setup](src/db/README.md) for its existing tables and migrations.

`GET /health` is public (`Cache-Control: no-store`). It returns HTTP 200 with
`{"status":"ok","service":"@ctbs/notification"}` when PostgreSQL and the configured email transport
(SMTP or Mailtrap Sandbox) are reachable and HTTP 503 with `status: "unavailable"` otherwise. It
does not send an email.

## Local development

Use Node.js 22 LTS or later and npm 10+. From the repository root:

```bash
npm ci
npm run build -w @ctbs/notification
docker compose up --build -d --wait notification
curl -fsS http://localhost:3002/health
```

Compose starts PostgreSQL, runs Notification migrations and starts Mailpit before Notification.
Copy `.env.example` to `.env` and fill in the local settings, including a valid Ed25519 public key,
before starting. To run Node on the host, start PostgreSQL and Mailpit separately, use a host-side
database URL, and publish Mailpit's SMTP port on loopback using a local Compose override. Export
the resulting settings and run `npm run start -w @ctbs/notification`. The base Compose file only
publishes the Mailpit web UI.

| Variable                                                          | Required                | Example                                                                                | Development / production                                                                                   |
| ----------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                        | No                      | `development`                                                                          | Defaults to development. Use `production` in production.                                                   |
| `NOTIFICATION_PORT`                                               | Yes                     | `3002`                                                                                 | HTTP port. Compose defaults to 3002.                                                                       |
| `LOG_LEVEL`                                                       | No                      | `info`                                                                                 | Pino JSON level. Defaults to info.                                                                         |
| `NOTIFICATION_DATABASE_URL`                                       | Runtime                 | `postgresql://notification_user:LOCAL_PASSWORD@postgres:5432/cinema_notification`      | Notification's own database.                                                                               |
| `NOTIFICATION_TEST_DATABASE_URL`                                  | With `NODE_ENV=test`    | `postgresql://notification_user:LOCAL_PASSWORD@postgres:5432/cinema_notification_test` | Separate test database.                                                                                    |
| `DB_SSL`, `DB_POOL_MIN`, `DB_POOL_MAX`, `DB_STATEMENT_TIMEOUT_MS` | No                      | `false`, `2`, `10`, `5000`                                                             | Shared PostgreSQL settings from `.env.example`. Enable verified TLS as required by your database provider. |
| `EMAIL_TRANSPORT`                                                 | No                      | `smtp`                                                                                 | Email transport mode: `smtp` (default) or `mailtrap_sandbox` (Mailtrap HTTPS API, port 443, PR #54).       |
| `SMTP_HOST`, `SMTP_PORT`                                          | When `smtp`             | `mailpit`, `1025`                                                                      | Required when `EMAIL_TRANSPORT=smtp`. Use `mailpit` in Compose; use a TLS-capable SMTP provider in prod.   |
| `SMTP_FROM`                                                       | Yes                     | `sender@example.test`                                                                  | Single sender address. Use the provider's authorized sender in production.                                 |
| `SMTP_SECURE`                                                     | No                      | `false`                                                                                | Use `true` for implicit TLS. Production and authenticated SMTP require STARTTLS when implicit TLS is off.  |
| `SMTP_USER`, `SMTP_PASSWORD`                                      | Paired, if used         | Empty for Mailpit                                                                      | Supply both only when the provider requires auth.                                                          |
| `MAILTRAP_API_TOKEN`, `MAILTRAP_INBOX_ID`                         | When `mailtrap_sandbox` | _(secret)_, `123456`                                                                   | Required when `EMAIL_TRANSPORT=mailtrap_sandbox` (HTTPS API port 443, PR #54).                             |
| `MAILTRAP_API_BASE_URL`                                           | No                      | `https://sandbox.api.mailtrap.io`                                                      | Optional HTTPS base URL override for `EMAIL_TRANSPORT=mailtrap_sandbox` (no credentials, query, or hash).  |
| `SERVICE_TOKEN_PUBLIC_KEY`                                        | Yes                     | Ed25519 SPKI public PEM                                                                | Accepts multiline PEM or literal `\n` separators. Startup rejects missing or invalid keys.                 |
| `SERVICE_TOKEN_ISSUER`, `SERVICE_TOKEN_AUDIENCE`                  | No                      | `core-api`, `notification`                                                             | Defaults shown. Coordinate values with Core API before deploying.                                          |
| `MAILPIT_UI_PORT`                                                 | No                      | `8025`                                                                                 | Compose publishes the UI on host loopback.                                                                 |

## Mailpit and QR

`createMailer(config.smtp)` reuses a non-pooled transporter. `verify()` checks SMTP connectivity.
`send({ to, subject, text, html })` accepts one recipient, a subject up to 200 characters without
control characters, and text and/or HTML with a 64 KiB limit per field. It returns a message ID or
throws a sanitized error. Escape user-provided values before interpolating them into HTML.

Run the SMTP smoke script from the repository root after Compose reports healthy:

```bash
docker compose exec -T notification node --input-type=module < services/notification/scripts/mailpit-smoke.mjs
```

PowerShell equivalent:

```powershell
Get-Content -Raw services/notification/scripts/mailpit-smoke.mjs |
  docker compose exec -T notification node --input-type=module
```

It verifies SMTP, sends to `recipient@example.test`, and checks the unique subject, recipient,
body, and message ID via the Mailpit API. You can also view the matching message at
`http://localhost:8025`. The script adds a single test message and leaves the inbox intact.

`await generateQrCode(payload)` returns a PNG `Buffer`. It accepts non-blank Unicode strings
up to 1,024 UTF-8 bytes and throws a sanitized error if validation or generation fails. Use
opaque IDs and keep personal data out of QR payloads. Ticket verification belongs to the check-in flow.

## Ed25519 service tokens

Core API keeps the Ed25519 private key. Give only its SPKI public PEM to Notification. For local
development, create an isolated key pair outside the repository with
`openssl genpkey -algorithm ED25519 -out dev-private.pem` and export the public key with
`openssl pkey -in dev-private.pem -pubout -out dev-public.pem`. Protect the private file and use
different keys in each environment. Unit tests generate ephemeral pairs in memory.

Use `Authorization: Bearer <JWT>`. The verifier pins JOSE algorithm `EdDSA` and the configured
Ed25519 key. It requires `iss`, a matching `aud` string or singleton array, integer Unix-second
`iat` and `exp`, and a space-separated `scope` containing the operation's exact scope. The
validity interval must satisfy `iat <= now < exp` and `1 <= exp - iat <= 60`. Clock tolerance
is zero and optional `nbf` is enforced. The proposed first scope is `notification:send`.
Agree the final operation scopes with the Core API owner when wiring business endpoints.

```typescript
const { serviceAuth } = parseNotificationEnv();
const verify = createServiceTokenVerifier(serviceAuth);
const requireSendScope = requireServiceToken(verify, 'notification:send');
```

Mount the middleware ahead of protected business handlers. Invalid credentials return HTTP 401
with a Bearer challenge. A valid token without the required scope returns HTTP 403.

## HTTP endpoint implemented (`POST /api/v1/notifications/send`)

Mounted in `src/app.ts` behind `requireServiceToken(verifyServiceToken, 'notification:send')` with a
`64kb` JSON body limit:

- **Validation**: `sendNotificationBodySchema` (strict Zod schema) supporting 4 notification types:
  `email_verification`, `password_reset`, `booking_ticket`, and `booking_cancelled`.
- **Template rendering & QR**: `renderNotificationEmail` escapes HTML fields, formats timestamps in Vietnam local time (`Asia/Ho_Chi_Minh`, `HH:mm DD/MM/YYYY`), formats VND amounts using `vi-VN` currency (`95.000 ₫`), renders safe HTTP(S) guest manage links and per-seat QR PNG images (verified up to 8 seats / 8 inline QR PNG images per email matching `MAX_HOLD_SEATS = 8`, capped at 64 KiB for both HTML and text via `MAX_HTML_BYTES` / `MAX_TEXT_BYTES` across all 4 templates) generated via `generateQrCode`, and throws `NotificationTemplateError` (`400`) on invalid template inputs or oversized bodies.
- **Persistence & log safety**: When `logStore` (`notification_logs` in `cinema_notification`) is wired, writes a pending log row with `request_id` (`varchar(128)`) before sending via the configured email transport (SMTP or Mailtrap Sandbox HTTPS API, PR #54) and updates it to `sent` (with `messageId`) or `failed` (with sanitized error message). Pino logger automatically redacts `guestManageToken` and `guestManageUrl` (including under `payload.*`).
- **Responses**: `200` (`{ notificationId, status: "sent" }`), `400` (`VALIDATION_ERROR`),
  `401` (invalid/missing/expired Ed25519 token), `403` (missing `notification:send` scope),
  `413` (`PAYLOAD_TOO_LARGE` when JSON body > 64 KiB), `502` (`NOTIFICATION_DELIVERY_FAILED`).

> **OpenAPI sync**: Both `GET /health` and `POST /api/v1/notifications/send` are documented in
> `services/notification/openapi.yaml` (v0.2.0).

```mermaid
sequenceDiagram
    participant Core as Core API
    participant Notification as Notification Service
    participant DB as cinema_notification
    participant SMTP as Mailpit / SMTP / Mailtrap Sandbox
    Core->>Core: Sign JWT with Ed25519 private key (exp - iat <= 60s)
    Core->>Notification: POST /api/v1/notifications/send (Bearer JWT + X-Request-Id)
    Notification->>Notification: Verify signature, iss, aud, scope, iat/exp
    alt Invalid signature, wrong audience, or expired token
        Notification-->>Core: 401 Unauthorized
    else Valid token without notification:send scope
        Notification-->>Core: 403 Forbidden
    else Verified and authorized
        Notification->>Notification: Validate payload (Zod), render HTML/text & QR PNG
        Notification->>DB: Insert pending row in notification_logs
        Notification->>SMTP: Send email using configured transport (SMTP / Mailtrap HTTPS)
        alt Email delivery unavailable
            SMTP-->>Notification: Delivery fails
            Notification->>DB: Update status = failed (sanitized reason)
            Notification-->>Core: 502 NOTIFICATION_DELIVERY_FAILED
        else Accepted
            SMTP-->>Notification: Message ID
            Notification->>DB: Update status = sent + messageId
            Notification-->>Core: 200 { notificationId, status: "sent" }
        end
    end
```

## Testing and limits

```bash
npm exec -- vitest run services/notification/tests
npm run check
npm run build
npm test
npm run lint:openapi
npm audit --audit-level=high --include=dev
```

Vitest exercises configuration, QR output, email template escaping, SMTP error handling, Ed25519
claims and signatures, Express authentication middleware, `POST /api/v1/notifications/send`, health,
and request logging. The Compose smoke test provides separate evidence of SMTP delivery, using the
[Mailpit API](https://mailpit.axllent.org/docs/api-v1/).

Known limitations: single-attempt SMTP delivery without a background retry queue or dead-letter
queue. The 60-second Ed25519 token lifetime bounds token exposure; replay prevention requires a
separate mechanism.
