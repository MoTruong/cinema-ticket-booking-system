# `@ctbs/payment`

Mock payment & webhook service for Cinema Ticket Booking System (Node.js 22, Express 5).

## Scope

- Simulated payment checkout & transaction status
- Server-to-server authentication via timing-safe API key
- HMAC-signed webhooks with timestamp and event ID replay protection

## Endpoints & Tables

| Method | Endpoint  | Purpose                                   |
| ------ | --------- | ----------------------------------------- |
| GET    | `/health` | Check process and payment database access |

Business endpoints and S2S specifications will be added in their dedicated tasks.

## Scripts

```bash
npm run typecheck -w @ctbs/payment
npm run build -w @ctbs/payment
npm run start -w @ctbs/payment
```
