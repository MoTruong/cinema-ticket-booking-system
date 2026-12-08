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
- `src/components/ui/` — Customized `shadcn/ui` components (`Button`, `Badge`, `Card`, `Sheet`)
- `src/components/seat-map/` — `SeatMap` (legend, screen, seat grid with arrow-key navigation) and `SeatButton`; seat images live in `public/seats/`
- `src/contexts/` — `BookingContext` (Flux: `useReducer` + pure `bookingReducer`, see route-tree doc §5.2B)
- `src/layouts/` — `RootLayout` and responsive `MainLayout` (header, mobile drawer nav, footer)
- `src/lib/` — `cn` utility, `QueryClient` config, `Intl` VND/VN date-time formatters (`Asia/Ho_Chi_Minh`)
- `src/pages/` — Lazy-loaded route pages
- `src/routes/` — React Router 8 Data Router configuration

## Scripts

```bash
npm run dev -w @ctbs/web
npm run build -w @ctbs/web
npm run preview -w @ctbs/web
npm run typecheck -w @ctbs/web
npm test -w @ctbs/web      # Vitest: reducer/formatter unit tests + SeatMap RTL tests (jsdom)
```
