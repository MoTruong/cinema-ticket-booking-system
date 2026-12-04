# `@ctbs/web`

Front-end SPA for Cinema Ticket Booking System (React 19, Vite, TypeScript, React Router 8 Data Router, TanStack Query 5, Tailwind CSS 4, `shadcn/ui`).

## Scope

- Public & Customer flows (movie discovery, showtime search, seat selection, guest/customer booking, ticket lookup)
- Staff check-in interface
- Manager & Admin operational dashboards (Recharts, `DataTable`)

## Structure

- `src/app/` — Root providers (`QueryClientProvider`, `RouterProvider`)
- `src/components/ui/` — Customized `shadcn/ui` components (`Button`, `Badge`, `Card`, `Sheet`)
- `src/layouts/` — `RootLayout` and responsive `MainLayout` (header, mobile drawer nav, footer)
- `src/lib/` — `cn` utility, `QueryClient` config, `Intl` VND/VN date-time formatters
- `src/pages/` — Lazy-loaded route pages
- `src/routes/` — React Router 8 Data Router configuration

## Scripts

```bash
npm run dev -w @ctbs/web
npm run build -w @ctbs/web
npm run preview -w @ctbs/web
npm run typecheck -w @ctbs/web
```
