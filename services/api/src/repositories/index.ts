import type { Knex } from 'knex';
import { createKnexCinemasRepository, type CinemasRepository } from './cinemas.js';
import { createKnexMoviesRepository, type MoviesRepository } from './movies.js';
import { createKnexShowtimesRepository, type ShowtimesRepository } from './showtimes.js';

export interface PublicCatalogRepositories {
  cinemas: CinemasRepository;
  movies: MoviesRepository;
  showtimes: ShowtimesRepository;
}

/**
 * Create all Knex-backed public catalog and showtime repositories for a DB instance.
 */
export function createKnexPublicCatalogRepositories(db: Knex): PublicCatalogRepositories {
  return {
    cinemas: createKnexCinemasRepository(db),
    movies: createKnexMoviesRepository(db),
    showtimes: createKnexShowtimesRepository(db),
  };
}

export { createKnexAdminCatalogRepository, type AdminCatalogRepository } from './admin-catalog.js';
export {
  DEFAULT_EXPIRED_BOOKING_SWEEP_BATCH_SIZE,
  expireOverduePendingBookings,
  type ExpireOverduePendingBookingsOptions,
  type ExpirePendingBookingsResult,
} from './booking-expiration.js';
export { createKnexCinemasRepository, type CinemasRepository } from './cinemas.js';
export {
  createKnexMoviesRepository,
  MOVIE_SORT_COLUMN_MAP,
  type MoviesRepository,
} from './movies.js';
export { createKnexShareRepository, isUuid, type ShareRepository } from './share.js';
export { createKnexReportsRepository, type ReportsRepository } from './reports.js';
export {
  createKnexShowtimesRepository,
  SHOWTIME_SORT_COLUMN_MAP,
  type ShowtimesRepository,
} from './showtimes.js';
