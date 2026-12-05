# `@ctbs/web`

Front-end SPA for Cinema Ticket Booking System (React 19, Vite, TypeScript, React Router 8 Data Router, TanStack Query 5, Tailwind CSS 4, `shadcn/ui`).

## Scope

- Public & Customer flows (movie discovery, showtime search, seat selection, guest/customer booking, ticket lookup)
- Staff check-in interface
- Manager & Admin operational dashboards (Recharts, `DataTable`)

## Architecture & Design Docs

- Route tree (React Router 8 Data Router), screen inventory (5 roles + SSR share page), and state placement: [docs/frontend-route-tree.md](../../docs/frontend-route-tree.md)

## Scripts

```bash
npm run typecheck -w @ctbs/web
```

> Status: Workspace initialized. Vite, React 19, Tailwind CSS 4, and `shadcn/ui` setup will be added in Sprint 1 (`feat/web-app-skeleton`).
