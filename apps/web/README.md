# `@ctbs/web`

Front-end SPA for Cinema Ticket Booking System (React 19, Vite, TypeScript, React Router 8 Data Router, TanStack Query 5, Tailwind CSS 4, `shadcn/ui`).

## Scope

- Public & Customer flows (movie discovery, showtime search, seat selection, guest/customer booking, ticket lookup)
- Staff check-in interface
- Manager & Admin operational dashboards (Recharts, `DataTable`)

## Architecture & Design Docs

- Route tree (React Router 8 Data Router), screen inventory (5 roles + SSR share page), and state placement: [docs/frontend-route-tree.md](../../docs/frontend-route-tree.md)

## Structure

- `src/app/` — Root providers (`QueryClientProvider`, `RouterProvider`)
- `src/components/admin/` — Shared operational `AdminTable`, `ConfirmActionDialog`, and user management modal forms (`UserFormDialog`)
- `src/components/ui/` — Customized `shadcn/ui` components (`Button`, `Badge`, `Card`, `Dialog`, `Sheet`)
- `src/components/seat-map/` — `SeatMap` (legend, screen, seat grid with arrow-key navigation) and `SeatButton`; seat images live in `public/seats/`
- `src/contexts/` — `BookingContext` (Flux: `useReducer` + pure `bookingReducer`, see route-tree doc §5.2B) and `AuthContext`
- `src/hooks/` — TanStack Query hooks including `use-ops`, `use-admin-users`, and `use-showtime-ops`
- `src/layouts/` — `RootLayout`, responsive `MainLayout` (header, mobile drawer nav, footer), `AccountLayout`, `BookingLayout`, and `OpsLayout`
- `src/lib/` — `cn` utility, `QueryClient` config, `api-client`, `admin-users-api`, and `Intl` VND/VN date-time formatters (`Asia/Ho_Chi_Minh`)
- `src/pages/` — Lazy-loaded route pages (including `admin/UsersPage.tsx` for `/admin/users`)
- `src/routes/` — React Router 8 Data Router configuration

## Scripts

```bash
npm run dev -w @ctbs/web
npm run build -w @ctbs/web
npm run preview -w @ctbs/web
npm run typecheck -w @ctbs/web
npm test -w @ctbs/web      # Vitest: reducer/formatter unit tests + SeatMap RTL tests (jsdom)
```
