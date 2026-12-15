import type { AgeRating, MovieStatus, ScreenFormat, ShowtimeStatus } from '@ctbs/shared';
import type { Knex } from 'knex';
import {
  resolveMinShowtimePriceVnd,
  resolveShowtimeSeatPricesVnd,
} from '../lib/pricing-resolver.js';
import { toIsoDate, toIsoDateTime } from '../lib/sql.js';
import { getVnDateParts } from '../lib/time-slot.js';
import type {
  ShareMovieData,
  ShareMovieUpcomingShowtime,
  ShareShowtimeData,
} from '../ssr/share-template.js';
import { loadActivePricingContext } from './pricing-context.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Check whether a string is formatted as a PostgreSQL UUID literal. */
export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

interface ShareMovieRow {
  id: string;
  slug: string;
  title: string;
  synopsis: string | null;
  duration_minutes: number;
  age_rating: AgeRating;
  release_date: Date | string;
  director: string | null;
  cast_members: string | null;
  language: string | null;
  subtitle: string | null;
  poster_url: string | null;
  status: MovieStatus;
}

interface ShareUpcomingShowtimeRow {
  id: string;
  cinema_id: string;
  cinema_name: string;
  screen_name: string;
  format: ScreenFormat;
  starts_at: Date | string;
}

interface ShareShowtimeJoinRow {
  id: string;
  movie_id: string;
  movie_slug: string;
  movie_title: string;
  movie_synopsis: string | null;
  movie_age_rating: AgeRating;
  movie_duration_minutes: number;
  movie_poster_url: string | null;
  cinema_id: string;
  cinema_name: string;
  cinema_address: string;
  cinema_city: string;
  screen_name: string;
  format: ScreenFormat;
  starts_at: Date | string;
  ends_at: Date | string;
  status: ShowtimeStatus;
}

export interface ShareRepository {
  findMovieByIdOrSlug(idOrSlug: string): Promise<ShareMovieData | null>;
  findShowtimeById(showtimeId: string): Promise<ShareShowtimeData | null>;
}

/**
 * Create a Knex-backed repository for public SSR share pages (/share/movies, /share/showtimes).
 */
export function createKnexShareRepository(db: Knex): ShareRepository {
  return {
    async findMovieByIdOrSlug(idOrSlug) {
      const trimmed = idOrSlug.trim();
      if (!trimmed) {
        return null;
      }

      const movieQuery = db<ShareMovieRow>('movies').select(
        'movies.id',
        'movies.slug',
        'movies.title',
        'movies.synopsis',
        'movies.duration_minutes',
        'movies.age_rating',
        db.raw("to_char(movies.release_date, 'YYYY-MM-DD') as release_date"),
        'movies.director',
        'movies.cast_members',
        'movies.language',
        'movies.subtitle',
        'movies.poster_url',
        'movies.status',
      );

      if (isUuid(trimmed)) {
        movieQuery.where((qb) => {
          qb.where('movies.id', trimmed).orWhere('movies.slug', trimmed);
        });
      } else {
        movieQuery.where('movies.slug', trimmed);
      }

      const movieRow = await movieQuery.first();
      if (!movieRow) {
        return null;
      }

      const [genreRows, showtimeRows] = await Promise.all([
        db<{ name: string }>('movie_genres as mg')
          .join('genres as g', 'g.id', 'mg.genre_id')
          .select('g.name')
          .where('mg.movie_id', movieRow.id)
          .orderBy('g.name', 'asc'),
        db<ShareUpcomingShowtimeRow>('showtimes')
          .join('cinemas', 'cinemas.id', 'showtimes.cinema_id')
          .join('screens', 'screens.id', 'showtimes.screen_id')
          .select(
            'showtimes.id',
            'showtimes.cinema_id',
            'cinemas.name as cinema_name',
            'screens.name as screen_name',
            'showtimes.format',
            'showtimes.starts_at',
          )
          .where('showtimes.movie_id', movieRow.id)
          .andWhere('showtimes.status', 'on_sale')
          .andWhere('cinemas.is_active', true)
          .andWhere('screens.is_active', true)
          .andWhere('showtimes.starts_at', '>=', db.fn.now())
          .orderBy('showtimes.starts_at', 'asc')
          .orderBy('showtimes.id', 'asc')
          .limit(6),
      ]);

      let upcomingShowtimes: ShareMovieUpcomingShowtime[] = [];
      if (showtimeRows.length > 0) {
        const { pricingRules, holidayDates } = await loadActivePricingContext(db, {
          formats: showtimeRows.map((row) => row.format),
          cinemaIds: showtimeRows.map((row) => row.cinema_id),
          vnDates: showtimeRows.map((row) => getVnDateParts(row.starts_at).date),
        });

        upcomingShowtimes = showtimeRows.map((row) => ({
          id: row.id,
          cinemaName: row.cinema_name,
          screenName: row.screen_name,
          format: row.format,
          startsAt: toIsoDateTime(row.starts_at),
          minPriceVnd:
            resolveMinShowtimePriceVnd({
              cinemaId: row.cinema_id,
              format: row.format,
              startsAt: row.starts_at,
              pricingRules,
              holidayDates,
            }) ?? null,
        }));
      }

      return {
        id: movieRow.id,
        slug: movieRow.slug,
        title: movieRow.title,
        synopsis: movieRow.synopsis,
        durationMinutes: Number(movieRow.duration_minutes),
        ageRating: movieRow.age_rating,
        releaseDate: toIsoDate(movieRow.release_date),
        director: movieRow.director,
        castMembers: movieRow.cast_members,
        language: movieRow.language,
        subtitle: movieRow.subtitle,
        posterUrl: movieRow.poster_url,
        status: movieRow.status,
        genres: genreRows.map((row) => row.name),
        upcomingShowtimes,
      };
    },

    async findShowtimeById(showtimeId) {
      const trimmed = showtimeId.trim();
      if (!isUuid(trimmed)) {
        return null;
      }

      const row = await db<ShareShowtimeJoinRow>('showtimes')
        .join('movies', 'movies.id', 'showtimes.movie_id')
        .join('cinemas', 'cinemas.id', 'showtimes.cinema_id')
        .join('screens', 'screens.id', 'showtimes.screen_id')
        .select(
          'showtimes.id',
          'showtimes.movie_id',
          'movies.slug as movie_slug',
          'movies.title as movie_title',
          'movies.synopsis as movie_synopsis',
          'movies.age_rating as movie_age_rating',
          'movies.duration_minutes as movie_duration_minutes',
          'movies.poster_url as movie_poster_url',
          'showtimes.cinema_id',
          'cinemas.name as cinema_name',
          'cinemas.address as cinema_address',
          'cinemas.city as cinema_city',
          'screens.name as screen_name',
          'showtimes.format',
          'showtimes.starts_at',
          'showtimes.ends_at',
          'showtimes.status',
        )
        .where('showtimes.id', trimmed)
        .andWhere('cinemas.is_active', true)
        .andWhere('screens.is_active', true)
        .first();

      if (!row || row.status === 'draft') {
        return null;
      }

      const vnDate = getVnDateParts(row.starts_at).date;
      const { pricingRules, holidayDates } = await loadActivePricingContext(db, {
        formats: [row.format],
        cinemaIds: [row.cinema_id],
        vnDates: [vnDate],
      });

      const seatPricesVnd = resolveShowtimeSeatPricesVnd({
        cinemaId: row.cinema_id,
        format: row.format,
        startsAt: row.starts_at,
        pricingRules,
        holidayDates,
      });
      const resolvedPrices = Object.values(seatPricesVnd).filter(
        (price): price is number => typeof price === 'number',
      );
      const minPriceVnd = resolvedPrices.length > 0 ? Math.min(...resolvedPrices) : null;

      return {
        id: row.id,
        movieId: row.movie_id,
        movieSlug: row.movie_slug,
        movieTitle: row.movie_title,
        movieSynopsis: row.movie_synopsis,
        movieAgeRating: row.movie_age_rating,
        movieDurationMinutes: Number(row.movie_duration_minutes),
        moviePosterUrl: row.movie_poster_url,
        cinemaId: row.cinema_id,
        cinemaName: row.cinema_name,
        cinemaAddress: row.cinema_address,
        cinemaCity: row.cinema_city,
        screenName: row.screen_name,
        format: row.format,
        startsAt: toIsoDateTime(row.starts_at),
        endsAt: toIsoDateTime(row.ends_at),
        status: row.status,
        minPriceVnd,
        seatPricesVnd,
      };
    },
  };
}
