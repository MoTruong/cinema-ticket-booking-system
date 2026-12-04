# `@ctbs/notification`

Email & QR e-ticket notification service for Cinema Ticket Booking System (Node.js 22, Express 5, Nodemailer, Mailpit, `qrcode`).

## Scope

- Transactional email delivery via Mailpit (verification, password reset, booking confirmation, cancellation)
- QR code generation for e-tickets
- Ed25519 service token verification (`aud`, `scope`, 60s expiry)

## Endpoints & Tables

| Method | Endpoint  | Purpose                                               |
| ------ | --------- | ----------------------------------------------------- |
| GET    | `/health` | Check process, notification database, and SMTP access |

Business endpoints and email delivery will be added in their dedicated tasks.

## Scripts

```bash
npm run typecheck -w @ctbs/notification
npm run build -w @ctbs/notification
npm run start -w @ctbs/notification
```
