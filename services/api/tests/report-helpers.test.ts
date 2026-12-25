import { describe, expect, it } from 'vitest';
import {
  buildRevenueReportResponse,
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
});
