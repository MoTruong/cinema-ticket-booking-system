import type {
  OccupancyReportItem,
  OccupancyReportQuery,
  OccupancyReportResponse,
  ReportGroupBy,
  ReportQuery,
  RevenueReportBucket,
  RevenueReportResponse,
} from '@ctbs/shared';
import { toIsoDateTime } from './sql.js';
import { VN_TIMEZONE, vnDateToUtcRange, type UtcDateRange } from './time-slot.js';

export const OCCUPANCY_INCLUDED_SHOWTIME_STATUSES = ['on_sale', 'started', 'completed'] as const;

export interface RevenueGroupingSpec {
  keySql: string;
  labelSql: string;
  orderBySql: string;
  needCinemasJoin: boolean;
  needMoviesJoin: boolean;
}

export interface RawRevenueBucketRow {
  bucket_key: string;
  bucket_label: string;
  bookings_count: number | string;
  tickets_sold: number | string;
  seats_revenue_vnd: number | string;
  concessions_revenue_vnd: number | string;
  total_revenue_vnd: number | string;
}

export interface RawOccupancyShowtimeRow {
  showtime_id: string;
  cinema_id: string;
  cinema_name: string;
  screen_id: string;
  screen_name: string;
  movie_id: string;
  movie_title: string;
  starts_at: Date | string;
  total_seats: number | string;
  sold_seats: number | string;
}

/**
 * Convert an inclusive Vietnam calendar date range [from, to] (YYYY-MM-DD) into a
 * half-open UTC ISO range [startIso, endIso) for sargable B-tree timestamp comparisons.
 */
export function vnDateRangeToUtcBounds(from: string, to: string): UtcDateRange {
  const fromRange = vnDateToUtcRange(from);
  const toRange = vnDateToUtcRange(to);
  if (to < from) {
    throw new Error('to date must be on or after from date');
  }
  return {
    startIso: fromRange.startIso,
    endIso: toRange.endIso,
  };
}

/**
 * Format an ISO calendar date (YYYY-MM-DD) as DD/MM/YYYY for Vietnam report labels.
 */
export function formatVnDayLabel(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) {
    throw new Error(`Invalid ISO date for Vietnam label: ${isoDate}`);
  }
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Format an ISO year-month (YYYY-MM) as MM/YYYY for Vietnam report labels.
 */
export function formatVnMonthLabel(isoYearMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(isoYearMonth);
  if (!match) {
    throw new Error(`Invalid ISO year-month for Vietnam label: ${isoYearMonth}`);
  }
  return `${match[2]}/${match[1]}`;
}

/**
 * Safely parse a PostgreSQL integer/bigint count or VND sum into a non-negative safe integer.
 */
export function toNonNegativeInt(value: number | string | null | undefined): number {
  if (value === null || value === undefined) {
    return 0;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      throw new Error(`Invalid non-negative integer value: "${value}"`);
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed < 0) {
      throw new Error(`Invalid non-negative integer value: "${value}"`);
    }
    return parsed;
  }
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid non-negative integer value: ${String(value)}`);
  }
  return value;
}

/**
 * Map a validated ReportGroupBy enum onto whitelisted PostgreSQL grouping, labeling,
 * ordering, and join requirements without interpolating user-supplied strings.
 */
export function resolveRevenueGroupingSpec(groupBy: ReportGroupBy): RevenueGroupingSpec {
  switch (groupBy) {
    case 'day':
      return {
        keySql: `to_char(fb.starts_at AT TIME ZONE '${VN_TIMEZONE}', 'YYYY-MM-DD')`,
        labelSql: `to_char(fb.starts_at AT TIME ZONE '${VN_TIMEZONE}', 'DD/MM/YYYY')`,
        orderBySql: 'bucket_key ASC',
        needCinemasJoin: false,
        needMoviesJoin: false,
      };
    case 'month':
      return {
        keySql: `to_char(fb.starts_at AT TIME ZONE '${VN_TIMEZONE}', 'YYYY-MM')`,
        labelSql: `to_char(fb.starts_at AT TIME ZONE '${VN_TIMEZONE}', 'MM/YYYY')`,
        orderBySql: 'bucket_key ASC',
        needCinemasJoin: false,
        needMoviesJoin: false,
      };
    case 'cinema':
      return {
        keySql: 'fb.cinema_id::text',
        labelSql: 'c.name',
        orderBySql: 'total_revenue_vnd DESC, bucket_label ASC, bucket_key ASC',
        needCinemasJoin: true,
        needMoviesJoin: false,
      };
    case 'movie':
      return {
        keySql: 'fb.movie_id::text',
        labelSql: 'm.title',
        orderBySql: 'total_revenue_vnd DESC, bucket_label ASC, bucket_key ASC',
        needCinemasJoin: false,
        needMoviesJoin: true,
      };
  }
}

/**
 * Aggregate raw database bucket rows into the validated RevenueReportResponse contract.
 */
export function buildRevenueReportResponse(
  query: Pick<ReportQuery, 'from' | 'to' | 'groupBy'>,
  rows: readonly RawRevenueBucketRow[],
): RevenueReportResponse {
  let totalBookings = 0;
  let totalTicketsSold = 0;
  let totalSeatsRevenueVnd = 0;
  let totalConcessionsRevenueVnd = 0;
  let totalRevenueVnd = 0;

  const buckets: RevenueReportBucket[] = rows.map((row) => {
    const bookingsCount = toNonNegativeInt(row.bookings_count);
    const ticketsSold = toNonNegativeInt(row.tickets_sold);
    const seatsRevenueVnd = toNonNegativeInt(row.seats_revenue_vnd);
    const concessionsRevenueVnd = toNonNegativeInt(row.concessions_revenue_vnd);
    const rowTotalRevenueVnd = toNonNegativeInt(row.total_revenue_vnd);

    totalBookings += bookingsCount;
    totalTicketsSold += ticketsSold;
    totalSeatsRevenueVnd += seatsRevenueVnd;
    totalConcessionsRevenueVnd += concessionsRevenueVnd;
    totalRevenueVnd += rowTotalRevenueVnd;

    return {
      key: String(row.bucket_key),
      label: String(row.bucket_label),
      bookingsCount,
      ticketsSold,
      seatsRevenueVnd,
      concessionsRevenueVnd,
      totalRevenueVnd: rowTotalRevenueVnd,
    };
  });

  return {
    from: query.from,
    to: query.to,
    groupBy: query.groupBy,
    summary: {
      totalBookings,
      totalTicketsSold,
      totalSeatsRevenueVnd,
      totalConcessionsRevenueVnd,
      totalRevenueVnd,
    },
    buckets,
  };
}

/**
 * Compute seat occupancy percentage (0..100, rounded to 2 decimal places) safely,
 * returning 0 when totalSeats or soldSeats is zero and clamping defensively at 100.
 */
export function calculateOccupancyRate(soldSeats: number, totalSeats: number): number {
  const validSoldSeats = toNonNegativeInt(soldSeats);
  const validTotalSeats = toNonNegativeInt(totalSeats);
  if (validTotalSeats === 0 || validSoldSeats === 0) {
    return 0;
  }
  const rounded = Math.round((validSoldSeats / validTotalSeats) * 10_000) / 100;
  return Math.min(100, rounded);
}

/**
 * Aggregate raw showtime occupancy rows into the validated OccupancyReportResponse contract
 * using capacity-weighted average occupancy across all matching showtimes.
 */
export function buildOccupancyReportResponse(
  query: Pick<OccupancyReportQuery, 'from' | 'to'>,
  rows: readonly RawOccupancyShowtimeRow[],
): OccupancyReportResponse {
  let totalSeats = 0;
  let totalSoldSeats = 0;

  const items: OccupancyReportItem[] = rows.map((row) => {
    const rowTotalSeats = toNonNegativeInt(row.total_seats);
    const soldSeats = toNonNegativeInt(row.sold_seats);
    totalSeats += rowTotalSeats;
    totalSoldSeats += soldSeats;

    return {
      showtimeId: row.showtime_id,
      cinemaId: row.cinema_id,
      cinemaName: row.cinema_name,
      screenId: row.screen_id,
      screenName: row.screen_name,
      movieId: row.movie_id,
      movieTitle: row.movie_title,
      startsAt: toIsoDateTime(row.starts_at),
      totalSeats: rowTotalSeats,
      soldSeats,
      occupancyRate: calculateOccupancyRate(soldSeats, rowTotalSeats),
    };
  });

  return {
    from: query.from,
    to: query.to,
    totalShowtimes: items.length,
    totalSeats,
    totalSoldSeats,
    averageOccupancyRate: calculateOccupancyRate(totalSoldSeats, totalSeats),
    items,
  };
}
