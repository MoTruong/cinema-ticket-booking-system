# `@ctbs/api` Repositories

Data-access layer built on Knex 3 (`cinema_api` PostgreSQL 17) using parameterized queries, whitelisted sort column mappings, batched relation loading to avoid N+1 queries, and transactional row-locked writes.

## Modules

- `admin-catalog.ts`: `createKnexAdminCatalogRepository` — transactional admin CRUD writes for cinemas, screens, screen seat layout read (`getScreenSeats`) and replacement (`standard`, `vip`, `couple`, optional `rowCount`), genres, movies, `movie_genres`, pricing rules, and concessions.
- `cinemas.ts`: `createKnexCinemasRepository` — paginated cinemas (`city`, `isActive`, `q`), single cinema lookup, and cinema screens.
- `movies.ts`: `createKnexMoviesRepository` — genres, paginated movies (`status`, `genreId`, `q`, `MOVIE_SORT_COLUMN_MAP`), `immutable_unaccent` + `pg_trgm` accent-insensitive Vietnamese search and autocomplete, and movie detail with batched `movie_genres` loading.
- `pricing-context.ts`: shared `selectPricingRuleColumns`, `mapPricingRuleRow`, and batched `loadActivePricingContext` (`pricing_rules` + `holidays`) reused across catalog, booking, seat-hold, admin, and SSR repositories.
- `share.ts`: `createKnexShareRepository` — public SSR share lookups (`findMovieByIdOrSlug` with genres & upcoming `on_sale` showtimes, `findShowtimeById` filtering active cinemas/screens and draft showtimes with resolved VND seat prices) safely rejecting non-UUID showtime IDs.
- `showtimes.ts`: `createKnexShowtimesRepository` — paginated showtimes (`cinemaId`, `movieId`, Vietnam `date`, `format`, `timeSlot`, `status`, `SHOWTIME_SORT_COLUMN_MAP`) with batched `minPriceVnd` resolution, showtime detail, active pricing rules, and active concessions.
- `seat-holds-showtimes.ts`: `createKnexSeatHoldsShowtimesRepository` — real-time seat map (`available`/`held`/`booked`), cinema-scoped confirmed showtime attendees listing with check-in summary, atomic seat holds (`SELECT ... FOR UPDATE`, `INSERT ... ON CONFLICT`, couple/orphan checks, anti-ghost caps), hold release, non-overlapping showtime scheduling (`23P01`), and lifecycle transitions (`cancelled` clears holds).
- `bookings.ts`: `createKnexBookingsRepository` — transactional `pending_payment` booking creation from active holds with server-side pricing, batched booking listing with deduplicated `loadShowtimeMetadataBatched` (no N+1) and `showtime` summary across list/detail/lookup, anti-IDOR detail reads, masked guest ticket lookup (`canManage`-gated QR visibility, hiding QR when non-confirmed), policy-enforced cancellation (accepting checkout token or expiring emailed signed token), single-use transactional e-ticket check-in (`bookings` -> `booking_seats` row locks), and atomic `processed_webhook_events` payment webhook handling with 128-bit CSPRNG opaque per-seat `TKT-...` QR issuance and guest-only signed manage tokens.
- `reports.ts`: `createKnexReportsRepository` — CTE-based revenue/ticket sales aggregation without concession row multiplication, and capacity-weighted showtime occupancy reporting (`on_sale`/`started`/`completed` showtimes, active seats only, including zero-ticket showtimes) in `Asia/Ho_Chi_Minh` timezone.
- `index.ts`: `createKnexPublicCatalogRepositories`, `createKnexAdminCatalogRepository`, `createKnexShareRepository`, and `createKnexReportsRepository` exports.

## Related Tables

`cinemas`, `screens`, `seats`, `genres`, `movies`, `movie_genres`, `showtimes`, `seat_holds`, `bookings`, `booking_seats`, `booking_concessions`, `processed_webhook_events`, `pricing_rules`, `holidays`, `concession_items`.

## Tests

```bash
npm test -w @ctbs/api
# With real PostgreSQL 17 test DB:
API_TEST_DATABASE_URL='postgres://...' npm test -w @ctbs/api
```
