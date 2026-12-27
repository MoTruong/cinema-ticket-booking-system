import type {
  ConcessionItem,
  PaginatedShowtimesResponse,
  PricingRule,
  ScreenFormat,
  ShowtimeDetail,
  ShowtimeListQuery,
  ShowtimeSortField,
  ShowtimeStatus,
  TimeSlot,
} from '@ctbs/shared';
import type { Knex } from 'knex';
import { resolveMinShowtimePriceVnd } from '../lib/pricing-resolver.js';
import { buildPaginationMeta, toIsoDateTime } from '../lib/sql.js';
import { getVnDateParts, VN_TIMEZONE, vnDateToUtcRange } from '../lib/time-slot.js';
import {
  loadActivePricingContext,
  mapPricingRuleRow,
  type PricingRuleRow,
  selectPricingRuleColumns,
} from './pricing-context.js';

export const SHOWTIME_SORT_COLUMN_MAP: Record<ShowtimeSortField, string> = {
  startsAt: 'showtimes.starts_at',
  createdAt: 'showtimes.created_at',
};

interface ShowtimeJoinRow {
  id: string;
  movie_id: string;
  cinema_id: string;
  screen_id: string;
  format: ScreenFormat;
  starts_at: Date | string;
  ends_at: Date | string;
  status: ShowtimeStatus;
  created_at: Date | string;
  updated_at: Date | string;
  movie_title: string;
  cinema_name: string;
  screen_name: string;
}

interface ConcessionRow {
  id: string;
  cinema_id: string | null;
  name: string;
  description: string | null;
  image_url: string | null;
  price_vnd: number;
  is_active: boolean;
}

export interface ShowtimesRepository {
  listShowtimes(query: ShowtimeListQuery): Promise<PaginatedShowtimesResponse>;
  getShowtimeById(showtimeId: string): Promise<ShowtimeDetail | null>;
  listPricingRules(cinemaId?: string): Promise<PricingRule[]>;
  listConcessions(cinemaId?: string): Promise<ConcessionItem[]>;
}

const VN_HOUR_EXPR = `EXTRACT(HOUR FROM (showtimes.starts_at AT TIME ZONE '${VN_TIMEZONE}'))`;

function applyTimeSlotFilter(qb: Knex.QueryBuilder, timeSlot: TimeSlot): void {
  switch (timeSlot) {
    case 'all_day':
      return;
    case 'morning':
      qb.whereRaw(`${VN_HOUR_EXPR} >= 6 AND ${VN_HOUR_EXPR} < 12`);
      return;
    case 'afternoon':
      qb.whereRaw(`${VN_HOUR_EXPR} >= 12 AND ${VN_HOUR_EXPR} < 17`);
      return;
    case 'evening':
      qb.whereRaw(`${VN_HOUR_EXPR} >= 17 AND ${VN_HOUR_EXPR} < 22`);
      return;
    case 'late_night':
      qb.whereRaw(`(${VN_HOUR_EXPR} >= 22 OR ${VN_HOUR_EXPR} < 6)`);
      return;
  }
}

function mapConcessionRow(row: ConcessionRow): ConcessionItem {
  return {
    id: row.id,
    cinemaId: row.cinema_id,
    name: row.name,
    description: row.description,
    imageUrl: row.image_url,
    priceVnd: Number(row.price_vnd),
    isActive: Boolean(row.is_active),
  };
}

function selectShowtimeDetailColumns() {
  return [
    'showtimes.id',
    'showtimes.movie_id',
    'showtimes.cinema_id',
    'showtimes.screen_id',
    'showtimes.format',
    'showtimes.starts_at',
    'showtimes.ends_at',
    'showtimes.status',
    'showtimes.created_at',
    'showtimes.updated_at',
    'movies.title as movie_title',
    'cinemas.name as cinema_name',
    'screens.name as screen_name',
  ] as const;
}

async function enrichShowtimesWithMinPrice(
  db: Knex,
  rows: readonly ShowtimeJoinRow[],
): Promise<ShowtimeDetail[]> {
  if (rows.length === 0) {
    return [];
  }

  const { pricingRules, holidayDates } = await loadActivePricingContext(db, {
    formats: rows.map((row) => row.format),
    cinemaIds: rows.map((row) => row.cinema_id),
    vnDates: rows.map((row) => getVnDateParts(row.starts_at).date),
  });

  return rows.map((row) => {
    const minPriceVnd = resolveMinShowtimePriceVnd({
      cinemaId: row.cinema_id,
      format: row.format,
      startsAt: row.starts_at,
      pricingRules,
      holidayDates,
    });

    return {
      id: row.id,
      movieId: row.movie_id,
      cinemaId: row.cinema_id,
      screenId: row.screen_id,
      format: row.format,
      startsAt: toIsoDateTime(row.starts_at),
      endsAt: toIsoDateTime(row.ends_at),
      status: row.status,
      createdAt: toIsoDateTime(row.created_at),
      updatedAt: toIsoDateTime(row.updated_at),
      movieTitle: row.movie_title,
      cinemaName: row.cinema_name,
      screenName: row.screen_name,
      ...(minPriceVnd !== undefined ? { minPriceVnd } : {}),
    };
  });
}

/**
 * Create a Knex-backed repository for public showtime, pricing rule, and concession queries.
 */
export function createKnexShowtimesRepository(db: Knex): ShowtimesRepository {
  return {
    async listShowtimes(query) {
      const baseQuery = db('showtimes');

      if (query.cinemaId !== undefined) {
        baseQuery.where('showtimes.cinema_id', query.cinemaId);
      }
      if (query.movieId !== undefined) {
        baseQuery.where('showtimes.movie_id', query.movieId);
      }
      if (query.format !== undefined) {
        baseQuery.where('showtimes.format', query.format);
      }
      if (query.status !== undefined) {
        baseQuery.where('showtimes.status', query.status);
      }
      if (query.date !== undefined) {
        const { startIso, endIso } = vnDateToUtcRange(query.date);
        baseQuery
          .where('showtimes.starts_at', '>=', startIso)
          .andWhere('showtimes.starts_at', '<', endIso);
      }
      if (query.timeSlot !== undefined) {
        applyTimeSlotFilter(baseQuery, query.timeSlot);
      }
      if (query.upcomingOnly === true) {
        baseQuery.where('showtimes.starts_at', '>', db.fn.now());
      }

      const countRow = await baseQuery
        .clone()
        .count<{ count: string | number }>('* as count')
        .first();
      const totalItems = Number(countRow?.count ?? 0);

      const sortColumn = SHOWTIME_SORT_COLUMN_MAP[query.sortBy];
      const offset = (query.page - 1) * query.pageSize;

      const rows = await baseQuery
        .clone()
        .join('movies', 'movies.id', 'showtimes.movie_id')
        .join('cinemas', 'cinemas.id', 'showtimes.cinema_id')
        .join('screens', 'screens.id', 'showtimes.screen_id')
        .select<ShowtimeJoinRow[]>(...selectShowtimeDetailColumns())
        .orderBy(sortColumn, query.sortOrder)
        .orderBy('showtimes.id', 'asc')
        .limit(query.pageSize)
        .offset(offset);

      const data = await enrichShowtimesWithMinPrice(db, rows);

      return {
        data,
        pagination: buildPaginationMeta(query.page, query.pageSize, totalItems),
      };
    },

    async getShowtimeById(showtimeId) {
      const row = await db('showtimes')
        .join('movies', 'movies.id', 'showtimes.movie_id')
        .join('cinemas', 'cinemas.id', 'showtimes.cinema_id')
        .join('screens', 'screens.id', 'showtimes.screen_id')
        .select<ShowtimeJoinRow[]>(...selectShowtimeDetailColumns())
        .where('showtimes.id', showtimeId)
        .first();

      if (!row) {
        return null;
      }

      const [detail] = await enrichShowtimesWithMinPrice(db, [row]);
      return detail ?? null;
    },

    async listPricingRules(cinemaId) {
      const query = db('pricing_rules')
        .select<PricingRuleRow[]>(...selectPricingRuleColumns(db))
        .where('is_active', true);

      if (cinemaId !== undefined) {
        query.where((qb) => {
          qb.where('cinema_id', cinemaId).orWhereNull('cinema_id');
        });
      }

      const rows = await query
        .orderBy('format', 'asc')
        .orderBy('seat_type', 'asc')
        .orderBy('day_type', 'asc')
        .orderBy('priority', 'desc')
        .orderBy('id', 'asc');

      return rows.map(mapPricingRuleRow);
    },

    async listConcessions(cinemaId) {
      const query = db<ConcessionRow>('concession_items')
        .select('id', 'cinema_id', 'name', 'description', 'image_url', 'price_vnd', 'is_active')
        .where('is_active', true);

      if (cinemaId !== undefined) {
        query.where((qb) => {
          qb.where('cinema_id', cinemaId).orWhereNull('cinema_id');
        });
      }

      const rows = await query
        .orderBy('price_vnd', 'asc')
        .orderBy('name', 'asc')
        .orderBy('id', 'asc');

      return rows.map(mapConcessionRow);
    },
  };
}
