import type {
  OccupancyReportQuery,
  OccupancyReportResponse,
  ReportQuery,
  RevenueReportResponse,
} from '@ctbs/shared';
import type { Knex } from 'knex';
import {
  OCCUPANCY_INCLUDED_SHOWTIME_STATUSES,
  buildOccupancyReportResponse,
  buildRevenueReportResponse,
  resolveRevenueGroupingSpec,
  vnDateRangeToUtcBounds,
  type RawOccupancyShowtimeRow,
  type RawRevenueBucketRow,
} from '../lib/report-helpers.js';

export interface ReportsRepository {
  getRevenueReport(query: ReportQuery): Promise<RevenueReportResponse>;
  getOccupancyReport(query: OccupancyReportQuery): Promise<OccupancyReportResponse>;
}

/**
 * Create a Knex-backed repository for revenue and sales analytics queries.
 * Uses pre-aggregated CTEs so seat counts never multiply booking-level concession totals.
 */
export function createKnexReportsRepository(db: Knex): ReportsRepository {
  return {
    async getRevenueReport(query: ReportQuery): Promise<RevenueReportResponse> {
      const { startIso, endIso } = vnDateRangeToUtcBounds(query.from, query.to);
      const grouping = resolveRevenueGroupingSpec(query.groupBy);

      const filteredBookingsCte = db('bookings as b')
        .join('showtimes as s', 's.id', 'b.showtime_id')
        .select(
          'b.id as booking_id',
          'b.cinema_id',
          's.movie_id',
          's.starts_at',
          'b.seats_total_vnd',
          'b.concessions_total_vnd',
          'b.total_amount_vnd',
        )
        .where('b.status', 'confirmed')
        .andWhere('s.starts_at', '>=', startIso)
        .andWhere('s.starts_at', '<', endIso);

      if (query.cinemaId !== undefined) {
        filteredBookingsCte
          .andWhere('b.cinema_id', query.cinemaId)
          .andWhere('s.cinema_id', query.cinemaId);
      }
      if (query.movieId !== undefined) {
        filteredBookingsCte.andWhere('s.movie_id', query.movieId);
      }

      const bookingTicketCountsCte = db('booking_seats as bs')
        .join('filtered_bookings as fb', 'fb.booking_id', 'bs.booking_id')
        .select('bs.booking_id')
        .select(db.raw('COUNT(*)::int as tickets_sold'))
        .where('bs.status', 'confirmed')
        .groupBy('bs.booking_id');

      const mainQuery = db
        .with('filtered_bookings', filteredBookingsCte)
        .with('booking_ticket_counts', bookingTicketCountsCte)
        .from('filtered_bookings as fb')
        .leftJoin('booking_ticket_counts as btc', 'btc.booking_id', 'fb.booking_id');

      if (grouping.needCinemasJoin) {
        mainQuery.join('cinemas as c', 'c.id', 'fb.cinema_id');
      }
      if (grouping.needMoviesJoin) {
        mainQuery.join('movies as m', 'm.id', 'fb.movie_id');
      }

      mainQuery
        .select(
          db.raw(`${grouping.keySql} as bucket_key`),
          db.raw(`${grouping.labelSql} as bucket_label`),
          db.raw('COUNT(fb.booking_id)::int as bookings_count'),
          db.raw('COALESCE(SUM(COALESCE(btc.tickets_sold, 0)), 0)::int as tickets_sold'),
          db.raw('COALESCE(SUM(fb.seats_total_vnd), 0)::bigint as seats_revenue_vnd'),
          db.raw('COALESCE(SUM(fb.concessions_total_vnd), 0)::bigint as concessions_revenue_vnd'),
          db.raw('COALESCE(SUM(fb.total_amount_vnd), 0)::bigint as total_revenue_vnd'),
        )
        .groupByRaw(`${grouping.keySql}, ${grouping.labelSql}`)
        .orderByRaw(grouping.orderBySql);

      const rows = (await mainQuery) as RawRevenueBucketRow[];
      return buildRevenueReportResponse(query, rows);
    },

    async getOccupancyReport(query: OccupancyReportQuery): Promise<OccupancyReportResponse> {
      const { startIso, endIso } = vnDateRangeToUtcBounds(query.from, query.to);

      const filteredShowtimesCte = db('showtimes as s')
        .select('s.id as showtime_id', 's.cinema_id', 's.screen_id', 's.movie_id', 's.starts_at')
        .whereIn('s.status', [...OCCUPANCY_INCLUDED_SHOWTIME_STATUSES])
        .andWhere('s.starts_at', '>=', startIso)
        .andWhere('s.starts_at', '<', endIso);

      if (query.cinemaId !== undefined) {
        filteredShowtimesCte.andWhere('s.cinema_id', query.cinemaId);
      }
      if (query.movieId !== undefined) {
        filteredShowtimesCte.andWhere('s.movie_id', query.movieId);
      }

      const screenCapacitiesCte = db('seats as st')
        .select('st.screen_id')
        .select(db.raw('COUNT(*)::int as total_seats'))
        .where('st.is_active', true)
        .whereIn('st.screen_id', db('filtered_showtimes').distinct('screen_id'))
        .groupBy('st.screen_id');

      const soldSeatCountsCte = db('booking_seats as bs')
        .join('bookings as b', 'b.id', 'bs.booking_id')
        .join('filtered_showtimes as fs', 'fs.showtime_id', 'bs.showtime_id')
        .select('bs.showtime_id')
        .select(db.raw('COUNT(*)::int as sold_seats'))
        .where('b.status', 'confirmed')
        .andWhere('bs.status', 'confirmed')
        .groupBy('bs.showtime_id');

      const rows = (await db
        .with('filtered_showtimes', filteredShowtimesCte)
        .with('screen_capacities', screenCapacitiesCte)
        .with('sold_seat_counts', soldSeatCountsCte)
        .from('filtered_showtimes as fs')
        .join('cinemas as c', 'c.id', 'fs.cinema_id')
        .join('screens as sc', 'sc.id', 'fs.screen_id')
        .join('movies as m', 'm.id', 'fs.movie_id')
        .leftJoin('screen_capacities as cap', 'cap.screen_id', 'fs.screen_id')
        .leftJoin('sold_seat_counts as ssc', 'ssc.showtime_id', 'fs.showtime_id')
        .select(
          'fs.showtime_id',
          'fs.cinema_id',
          'c.name as cinema_name',
          'fs.screen_id',
          'sc.name as screen_name',
          'fs.movie_id',
          'm.title as movie_title',
          'fs.starts_at',
          db.raw('COALESCE(cap.total_seats, 0)::int as total_seats'),
          db.raw('COALESCE(ssc.sold_seats, 0)::int as sold_seats'),
        )
        .orderBy('fs.starts_at', 'asc')
        .orderBy('fs.showtime_id', 'asc')) as RawOccupancyShowtimeRow[];

      return buildOccupancyReportResponse(query, rows);
    },
  };
}
