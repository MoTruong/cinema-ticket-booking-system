import { describe, expect, it } from 'vitest';
import {
  OCCUPANCY_INCLUDED_SHOWTIME_STATUSES,
  buildOccupancyReportResponse,
  buildRevenueReportResponse,
  calculateOccupancyRate,
  formatVnDayLabel,
  formatVnMonthLabel,
  resolveRevenueGroupingSpec,
  toNonNegativeInt,
  vnDateRangeToUtcBounds,
} from '../src/lib/report-helpers.js';

describe('Report calculation and formatting helpers', () => {
  it('converts a single Vietnam calendar day into half-open UTC bounds', () => {
    expect(vnDateRangeToUtcBounds('2026-12-20', '2026-12-20')).toEqual({
      startIso: '2026-12-19T17:00:00.000Z',
      endIso: '2026-12-20T17:00:00.000Z',
    });
  });

  it('converts multi-day and cross-year Vietnam ranges into UTC bounds', () => {
    expect(vnDateRangeToUtcBounds('2026-12-30', '2027-01-02')).toEqual({
      startIso: '2026-12-29T17:00:00.000Z',
      endIso: '2027-01-02T17:00:00.000Z',
    });
  });

  it('rejects reversed or malformed dates in vnDateRangeToUtcBounds', () => {
    expect(() => vnDateRangeToUtcBounds('2026-12-21', '2026-12-20')).toThrow(
      'to date must be on or after from date',
    );
    expect(() => vnDateRangeToUtcBounds('not-a-date', '2026-12-20')).toThrow(
      /Invalid Vietnam calendar date/,
    );
  });

  it('formats Vietnam day and month labels as DD/MM/YYYY and MM/YYYY', () => {
    expect(formatVnDayLabel('2026-12-20')).toBe('20/12/2026');
    expect(formatVnMonthLabel('2026-12')).toBe('12/2026');
    expect(() => formatVnDayLabel('20/12/2026')).toThrow(/Invalid ISO date/);
    expect(() => formatVnMonthLabel('2026-12-01')).toThrow(/Invalid ISO year-month/);
  });

  it('parses PostgreSQL numeric strings, integers, and nullish values safely in toNonNegativeInt', () => {
    expect(toNonNegativeInt(0)).toBe(0);
    expect(toNonNegativeInt(490000)).toBe(490000);
    expect(toNonNegativeInt('95000')).toBe(95000);
    expect(toNonNegativeInt(' 125000 ')).toBe(125000);
    expect(toNonNegativeInt(null)).toBe(0);
    expect(toNonNegativeInt(undefined)).toBe(0);
  });

  it('rejects negative, NaN, empty, or non-integer values in toNonNegativeInt', () => {
    expect(() => toNonNegativeInt(-1)).toThrow(/Invalid non-negative integer/);
    expect(() => toNonNegativeInt(95.5)).toThrow(/Invalid non-negative integer/);
    expect(() => toNonNegativeInt('')).toThrow(/Invalid non-negative integer/);
    expect(() => toNonNegativeInt('abc')).toThrow(/Invalid non-negative integer/);
    expect(() => toNonNegativeInt(Number.NaN)).toThrow(/Invalid non-negative integer/);
  });

  it('resolves strict whitelisted grouping specs for day, month, cinema, and movie', () => {
    const daySpec = resolveRevenueGroupingSpec('day');
    expect(daySpec.keySql).toContain('Asia/Ho_Chi_Minh');
    expect(daySpec.keySql).toContain('YYYY-MM-DD');
    expect(daySpec.needCinemasJoin).toBe(false);
    expect(daySpec.needMoviesJoin).toBe(false);

    const monthSpec = resolveRevenueGroupingSpec('month');
    expect(monthSpec.keySql).toContain('YYYY-MM');
    expect(monthSpec.labelSql).toContain('MM/YYYY');
    expect(monthSpec.needCinemasJoin).toBe(false);
    expect(monthSpec.needMoviesJoin).toBe(false);

    const cinemaSpec = resolveRevenueGroupingSpec('cinema');
    expect(cinemaSpec.keySql).toBe('fb.cinema_id::text');
    expect(cinemaSpec.labelSql).toBe('c.name');
    expect(cinemaSpec.needCinemasJoin).toBe(true);
    expect(cinemaSpec.needMoviesJoin).toBe(false);

    const movieSpec = resolveRevenueGroupingSpec('movie');
    expect(movieSpec.keySql).toBe('fb.movie_id::text');
    expect(movieSpec.labelSql).toBe('m.title');
    expect(movieSpec.needCinemasJoin).toBe(false);
    expect(movieSpec.needMoviesJoin).toBe(true);
  });

  it('builds Sprint 3 reference revenue totals from stringified PostgreSQL bigint columns', () => {
    const report = buildRevenueReportResponse(
      { from: '2026-12-20', to: '2026-12-20', groupBy: 'day' },
      [
        {
          bucket_key: '2026-12-20',
          bucket_label: '20/12/2026',
          bookings_count: '2',
          tickets_sold: '3',
          seats_revenue_vnd: '395000',
          concessions_revenue_vnd: '95000',
          total_revenue_vnd: '490000',
        },
      ],
    );

    expect(report).toEqual({
      from: '2026-12-20',
      to: '2026-12-20',
      groupBy: 'day',
      summary: {
        totalBookings: 2,
        totalTicketsSold: 3,
        totalSeatsRevenueVnd: 395000,
        totalConcessionsRevenueVnd: 95000,
        totalRevenueVnd: 490000,
      },
      buckets: [
        {
          key: '2026-12-20',
          label: '20/12/2026',
          bookingsCount: 2,
          ticketsSold: 3,
          seatsRevenueVnd: 395000,
          concessionsRevenueVnd: 95000,
          totalRevenueVnd: 490000,
        },
      ],
    });
  });

  it('sums multi-bucket totals numerically and returns zeroed summary for empty results', () => {
    const multi = buildRevenueReportResponse(
      { from: '2026-12-19', to: '2026-12-20', groupBy: 'day' },
      [
        {
          bucket_key: '2026-12-19',
          bucket_label: '19/12/2026',
          bookings_count: '1',
          tickets_sold: '1',
          seats_revenue_vnd: '100000',
          concessions_revenue_vnd: '0',
          total_revenue_vnd: '100000',
        },
        {
          bucket_key: '2026-12-20',
          bucket_label: '20/12/2026',
          bookings_count: 1,
          tickets_sold: 2,
          seats_revenue_vnd: 150000,
          concessions_revenue_vnd: 45000,
          total_revenue_vnd: 195000,
        },
      ],
    );

    expect(multi.summary).toEqual({
      totalBookings: 2,
      totalTicketsSold: 3,
      totalSeatsRevenueVnd: 250000,
      totalConcessionsRevenueVnd: 45000,
      totalRevenueVnd: 295000,
    });

    const empty = buildRevenueReportResponse(
      { from: '2026-12-01', to: '2026-12-02', groupBy: 'cinema' },
      [],
    );
    expect(empty).toEqual({
      from: '2026-12-01',
      to: '2026-12-02',
      groupBy: 'cinema',
      summary: {
        totalBookings: 0,
        totalTicketsSold: 0,
        totalSeatsRevenueVnd: 0,
        totalConcessionsRevenueVnd: 0,
        totalRevenueVnd: 0,
      },
      buckets: [],
    });
  });

  it('exposes the exact eligible showtime statuses for occupancy reports', () => {
    expect(OCCUPANCY_INCLUDED_SHOWTIME_STATUSES).toEqual(['on_sale', 'started', 'completed']);
  });

  it('computes exact, 2-decimal rounded, 0%, and 100% occupancy rates', () => {
    expect(calculateOccupancyRate(3, 30)).toBe(10);
    expect(calculateOccupancyRate(2, 30)).toBe(6.67);
    expect(calculateOccupancyRate(1, 3)).toBe(33.33);
    expect(calculateOccupancyRate(0, 10)).toBe(0);
    expect(calculateOccupancyRate(20, 20)).toBe(100);
  });

  it('handles zero capacity safely and defensively clamps soldSeats > totalSeats at 100%', () => {
    expect(calculateOccupancyRate(0, 0)).toBe(0);
    expect(calculateOccupancyRate(5, 0)).toBe(0);
    expect(calculateOccupancyRate(25, 20)).toBe(100);
  });

  it('rejects negative, fractional, or NaN inputs in calculateOccupancyRate', () => {
    expect(() => calculateOccupancyRate(-1, 10)).toThrow(/Invalid non-negative integer/);
    expect(() => calculateOccupancyRate(1, -10)).toThrow(/Invalid non-negative integer/);
    expect(() => calculateOccupancyRate(1.5, 10)).toThrow(/Invalid non-negative integer/);
    expect(() => calculateOccupancyRate(1, Number.NaN)).toThrow(/Invalid non-negative integer/);
  });

  it('computes capacity-weighted averageOccupancyRate across rooms with different capacities (Sprint 3 reference)', () => {
    const report = buildOccupancyReportResponse({ from: '2028-07-10', to: '2028-07-10' }, [
      {
        showtime_id: '30000000-0000-4000-8000-000000000001',
        cinema_id: '20000000-0000-4000-8000-000000000001',
        cinema_name: 'AURA Làng Đại Học',
        screen_id: '40000000-0000-4000-8000-000000000001',
        screen_name: 'Phòng 01',
        movie_id: '50000000-0000-4000-8000-000000000001',
        movie_title: 'Hành Trình Ngân Hà',
        starts_at: '2028-07-10T07:00:00.000Z',
        total_seats: '10',
        sold_seats: '1',
      },
      {
        showtime_id: '30000000-0000-4000-8000-000000000002',
        cinema_id: '20000000-0000-4000-8000-000000000001',
        cinema_name: 'AURA Làng Đại Học',
        screen_id: '40000000-0000-4000-8000-000000000002',
        screen_name: 'Phòng 02',
        movie_id: '50000000-0000-4000-8000-000000000001',
        movie_title: 'Hành Trình Ngân Hà',
        starts_at: '2028-07-10T12:00:00.000Z',
        total_seats: '20',
        sold_seats: '2',
      },
    ]);

    expect(report).toEqual({
      from: '2028-07-10',
      to: '2028-07-10',
      totalShowtimes: 2,
      totalSeats: 30,
      totalSoldSeats: 3,
      averageOccupancyRate: 10,
      items: [
        {
          showtimeId: '30000000-0000-4000-8000-000000000001',
          cinemaId: '20000000-0000-4000-8000-000000000001',
          cinemaName: 'AURA Làng Đại Học',
          screenId: '40000000-0000-4000-8000-000000000001',
          screenName: 'Phòng 01',
          movieId: '50000000-0000-4000-8000-000000000001',
          movieTitle: 'Hành Trình Ngân Hà',
          startsAt: '2028-07-10T07:00:00.000Z',
          totalSeats: 10,
          soldSeats: 1,
          occupancyRate: 10,
        },
        {
          showtimeId: '30000000-0000-4000-8000-000000000002',
          cinemaId: '20000000-0000-4000-8000-000000000001',
          cinemaName: 'AURA Làng Đại Học',
          screenId: '40000000-0000-4000-8000-000000000002',
          screenName: 'Phòng 02',
          movieId: '50000000-0000-4000-8000-000000000001',
          movieTitle: 'Hành Trình Ngân Hà',
          startsAt: '2028-07-10T12:00:00.000Z',
          totalSeats: 20,
          soldSeats: 2,
          occupancyRate: 10,
        },
      ],
    });

    // After cancelling the 1 ticket in the 10-seat room: weighted avg is 2/30 = 6.67% (NOT unweighted (0+10)/2 = 5%)
    const afterCancel = buildOccupancyReportResponse({ from: '2028-07-10', to: '2028-07-10' }, [
      {
        showtime_id: '30000000-0000-4000-8000-000000000001',
        cinema_id: '20000000-0000-4000-8000-000000000001',
        cinema_name: 'AURA Làng Đại Học',
        screen_id: '40000000-0000-4000-8000-000000000001',
        screen_name: 'Phòng 01',
        movie_id: '50000000-0000-4000-8000-000000000001',
        movie_title: 'Hành Trình Ngân Hà',
        starts_at: new Date('2028-07-10T07:00:00.000Z'),
        total_seats: 10,
        sold_seats: 0,
      },
      {
        showtime_id: '30000000-0000-4000-8000-000000000002',
        cinema_id: '20000000-0000-4000-8000-000000000001',
        cinema_name: 'AURA Làng Đại Học',
        screen_id: '40000000-0000-4000-8000-000000000002',
        screen_name: 'Phòng 02',
        movie_id: '50000000-0000-4000-8000-000000000001',
        movie_title: 'Hành Trình Ngân Hà',
        starts_at: new Date('2028-07-10T12:00:00.000Z'),
        total_seats: 20,
        sold_seats: 2,
      },
    ]);

    expect(afterCancel.totalShowtimes).toBe(2);
    expect(afterCancel.totalSeats).toBe(30);
    expect(afterCancel.totalSoldSeats).toBe(2);
    expect(afterCancel.averageOccupancyRate).toBe(6.67);
    expect(afterCancel.items[0]?.occupancyRate).toBe(0);
    expect(afterCancel.items[1]?.occupancyRate).toBe(10);
  });

  it('includes zero-ticket showtimes in denominator and returns zeroed summary for empty sets', () => {
    const withZeroTicket = buildOccupancyReportResponse({ from: '2028-07-10', to: '2028-07-10' }, [
      {
        showtime_id: '30000000-0000-4000-8000-000000000003',
        cinema_id: '20000000-0000-4000-8000-000000000001',
        cinema_name: 'AURA Làng Đại Học',
        screen_id: '40000000-0000-4000-8000-000000000003',
        screen_name: 'Phòng 03',
        movie_id: '50000000-0000-4000-8000-000000000001',
        movie_title: 'Phim Chưa Bán Ghế',
        starts_at: '2028-07-10T09:00:00.000Z',
        total_seats: 50,
        sold_seats: 0,
      },
    ]);

    expect(withZeroTicket).toMatchObject({
      totalShowtimes: 1,
      totalSeats: 50,
      totalSoldSeats: 0,
      averageOccupancyRate: 0,
    });
    expect(withZeroTicket.items[0]?.soldSeats).toBe(0);
    expect(withZeroTicket.items[0]?.occupancyRate).toBe(0);

    const empty = buildOccupancyReportResponse({ from: '2025-01-01', to: '2025-01-02' }, []);
    expect(empty).toEqual({
      from: '2025-01-01',
      to: '2025-01-02',
      totalShowtimes: 0,
      totalSeats: 0,
      totalSoldSeats: 0,
      averageOccupancyRate: 0,
      items: [],
    });
  });
});
