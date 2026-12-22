import type {
  ReportGroupBy,
  ReportQuery,
  RevenueReportBucket,
  RevenueReportResponse,
} from '@ctbs/shared';
import { VN_TIMEZONE, vnDateToUtcRange, type UtcDateRange } from './time-slot.js';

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
