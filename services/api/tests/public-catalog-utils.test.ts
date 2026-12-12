import { CinemaListQuerySchema, UuidSchema, type PricingRule } from '@ctbs/shared';
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/lib/errors.js';
import { resolveMinShowtimePriceVnd } from '../src/lib/pricing-resolver.js';
import {
  buildPaginationMeta,
  escapeLikePattern,
  toIsoDate,
  toIsoDateTime,
  toNullableIsoDate,
} from '../src/lib/sql.js';
import {
  classifyVnDayType,
  classifyVnTimeSlot,
  getVnDateParts,
  vnDateToUtcRange,
} from '../src/lib/time-slot.js';
import { parseWithSchema } from '../src/lib/validation.js';

function makeRule(overrides: Partial<PricingRule> = {}): PricingRule {
  return {
    id: '88888888-8888-4888-8888-888888888801',
    name: 'Baseline rule',
    cinemaId: null,
    format: '2D',
    seatType: 'standard',
    dayType: 'weekday',
    timeSlot: 'all_day',
    priceVnd: 75000,
    effectiveFrom: '2026-01-01',
    effectiveTo: null,
    priority: 10,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('sql utilities', () => {
  it('escapeLikePattern escapes backslashes, percent signs, and underscores', () => {
    expect(escapeLikePattern('100%_off\\deal')).toBe('100\\%\\_off\\\\deal');
  });

  it('escapeLikePattern preserves normal keywords and leaves quotes untouched for parameterized bindings', () => {
    expect(escapeLikePattern("Dune: Part Two 'OR 1=1")).toBe("Dune: Part Two 'OR 1=1");
  });

  it('buildPaginationMeta handles zero items cleanly', () => {
    expect(buildPaginationMeta(1, 20, 0)).toEqual({
      page: 1,
      pageSize: 20,
      totalItems: 0,
      totalPages: 0,
    });
  });

  it('buildPaginationMeta computes exact and partial last page totals', () => {
    expect(buildPaginationMeta(2, 10, 20)).toEqual({
      page: 2,
      pageSize: 10,
      totalItems: 20,
      totalPages: 2,
    });
    expect(buildPaginationMeta(3, 10, 21)).toEqual({
      page: 3,
      pageSize: 10,
      totalItems: 21,
      totalPages: 3,
    });
  });

  it('toIsoDate extracts YYYY-MM-DD from string values without timezone drift', () => {
    expect(toIsoDate('2026-12-20')).toBe('2026-12-20');
    expect(toIsoDate('2026-12-20T23:59:59.000Z')).toBe('2026-12-20');
  });

  it('toIsoDate formats local Date instances using local calendar components', () => {
    const localMidnight = new Date(2026, 11, 25, 0, 0, 0, 0);
    expect(toIsoDate(localMidnight)).toBe('2026-12-25');
  });

  it('toNullableIsoDate returns null for null/undefined and formats present dates', () => {
    expect(toNullableIsoDate(null)).toBeNull();
    expect(toNullableIsoDate(undefined)).toBeNull();
    expect(toNullableIsoDate('2027-01-15')).toBe('2027-01-15');
  });

  it('toIsoDateTime normalizes Date and ISO strings to UTC ISO-8601', () => {
    expect(toIsoDateTime(new Date('2026-12-20T12:30:00.000Z'))).toBe('2026-12-20T12:30:00.000Z');
    expect(toIsoDateTime('2026-12-20T19:30:00+07:00')).toBe('2026-12-20T12:30:00.000Z');
  });
});

describe('Vietnam timezone & time-slot utilities', () => {
  it('vnDateToUtcRange converts a Vietnam calendar day into exact UTC boundaries', () => {
    expect(vnDateToUtcRange('2026-12-20')).toEqual({
      startIso: '2026-12-19T17:00:00.000Z',
      endIso: '2026-12-20T17:00:00.000Z',
    });
  });

  it('vnDateToUtcRange throws on invalid calendar dates', () => {
    expect(() => vnDateToUtcRange('not-a-date')).toThrow(/Invalid Vietnam calendar date/);
  });

  it('getVnDateParts converts late-night UTC timestamps across the UTC+7 midnight boundary', () => {
    // 2026-12-19T17:30:00Z = 2026-12-20 00:30:00+07:00 (Sunday)
    expect(getVnDateParts('2026-12-19T17:30:00.000Z')).toEqual({
      date: '2026-12-20',
      hour: 0,
      dayOfWeek: 0,
    });
  });

  it('getVnDateParts throws on invalid timestamps', () => {
    expect(() => getVnDateParts('invalid-timestamp')).toThrow(/Invalid timestamp/);
  });

  it('classifyVnTimeSlot classifies morning (06:00-11:59) boundaries accurately', () => {
    expect(classifyVnTimeSlot('2026-12-20T05:59:00+07:00')).toBe('late_night');
    expect(classifyVnTimeSlot('2026-12-20T06:00:00+07:00')).toBe('morning');
    expect(classifyVnTimeSlot('2026-12-20T11:59:00+07:00')).toBe('morning');
  });

  it('classifyVnTimeSlot classifies afternoon (12:00-16:59) boundaries accurately', () => {
    expect(classifyVnTimeSlot('2026-12-20T12:00:00+07:00')).toBe('afternoon');
    expect(classifyVnTimeSlot('2026-12-20T16:59:00+07:00')).toBe('afternoon');
  });

  it('classifyVnTimeSlot classifies evening (17:00-21:59) and late_night (22:00-05:59) boundaries', () => {
    expect(classifyVnTimeSlot('2026-12-20T17:00:00+07:00')).toBe('evening');
    expect(classifyVnTimeSlot('2026-12-20T21:59:00+07:00')).toBe('evening');
    expect(classifyVnTimeSlot('2026-12-20T22:00:00+07:00')).toBe('late_night');
    expect(classifyVnTimeSlot('2026-12-20T01:15:00+07:00')).toBe('late_night');
  });

  it('classifyVnDayType distinguishes weekday, weekend, and holiday precedence', () => {
    const holidays = new Set(['2026-12-25', '2026-12-20']);
    // 2026-12-21 is Monday in VN
    expect(classifyVnDayType('2026-12-21T14:00:00+07:00', holidays)).toBe('weekday');
    // 2026-12-19 is Saturday in VN
    expect(classifyVnDayType('2026-12-19T14:00:00+07:00', holidays)).toBe('weekend');
    // 2026-12-25 is Friday, marked as holiday
    expect(classifyVnDayType('2026-12-25T14:00:00+07:00', holidays)).toBe('holiday');
    // 2026-12-20 is Sunday, holiday takes precedence over weekend
    expect(classifyVnDayType('2026-12-20T14:00:00+07:00', holidays)).toBe('holiday');
  });
});

describe('pricing-resolver', () => {
  const cinemaA = '11111111-1111-4111-8111-111111111101';
  const cinemaB = '11111111-1111-4111-8111-111111111102';
  const holidays = new Set(['2026-12-25']);

  it('returns the lowest price across seat types for matching global rules', () => {
    const price = resolveMinShowtimePriceVnd({
      cinemaId: cinemaA,
      format: '2D',
      startsAt: '2026-12-21T19:30:00+07:00',
      holidayDates: holidays,
      pricingRules: [
        makeRule({ seatType: 'vip', priceVnd: 95000 }),
        makeRule({
          id: '88888888-8888-4888-8888-888888888802',
          seatType: 'standard',
          priceVnd: 75000,
        }),
        makeRule({
          id: '88888888-8888-4888-8888-888888888803',
          seatType: 'couple',
          priceVnd: 105000,
        }),
      ],
    });
    expect(price).toBe(75000);
  });

  it('prefers cinema-specific rules over global defaults even if global has higher price or priority', () => {
    const price = resolveMinShowtimePriceVnd({
      cinemaId: cinemaA,
      format: '2D',
      startsAt: '2026-12-21T19:30:00+07:00',
      holidayDates: holidays,
      pricingRules: [
        makeRule({ seatType: 'standard', cinemaId: null, priceVnd: 75000, priority: 50 }),
        makeRule({
          id: '88888888-8888-4888-8888-888888888802',
          seatType: 'standard',
          cinemaId: cinemaA,
          priceVnd: 89000,
          priority: 1,
        }),
        makeRule({
          id: '88888888-8888-4888-8888-888888888803',
          seatType: 'standard',
          cinemaId: cinemaB,
          priceVnd: 50000,
        }),
      ],
    });
    expect(price).toBe(89000);
  });

  it('prefers specific timeSlot rule over all_day within the same cinema scope', () => {
    const price = resolveMinShowtimePriceVnd({
      cinemaId: cinemaA,
      format: '2D',
      startsAt: '2026-12-21T09:00:00+07:00',
      holidayDates: holidays,
      pricingRules: [
        makeRule({ timeSlot: 'all_day', priceVnd: 75000, priority: 90 }),
        makeRule({
          id: '88888888-8888-4888-8888-888888888802',
          timeSlot: 'morning',
          priceVnd: 60000,
          priority: 5,
        }),
      ],
    });
    expect(price).toBe(60000);
  });

  it('breaks ties within the same scope and timeSlot by highest priority', () => {
    const price = resolveMinShowtimePriceVnd({
      cinemaId: cinemaA,
      format: 'IMAX',
      startsAt: '2026-12-21T20:00:00+07:00',
      holidayDates: holidays,
      pricingRules: [
        makeRule({ format: 'IMAX', priceVnd: 155000, priority: 10 }),
        makeRule({
          id: '88888888-8888-4888-8888-888888888802',
          format: 'IMAX',
          priceVnd: 170000,
          priority: 40,
        }),
      ],
    });
    expect(price).toBe(170000);
  });

  it('uses deterministic id comparison when scope, timeSlot, and priority tie', () => {
    const price = resolveMinShowtimePriceVnd({
      cinemaId: cinemaA,
      format: '2D',
      startsAt: '2026-12-21T14:00:00+07:00',
      holidayDates: holidays,
      pricingRules: [
        makeRule({ id: '88888888-8888-4888-8888-888888888899', priceVnd: 99000, priority: 10 }),
        makeRule({ id: '88888888-8888-4888-8888-888888888801', priceVnd: 65000, priority: 10 }),
      ],
    });
    expect(price).toBe(65000);
  });

  it('enforces effectiveFrom and effectiveTo inclusive date window', () => {
    const price = resolveMinShowtimePriceVnd({
      cinemaId: cinemaA,
      format: '2D',
      startsAt: '2026-12-21T14:00:00+07:00',
      holidayDates: holidays,
      pricingRules: [
        makeRule({ effectiveFrom: '2026-12-22', priceVnd: 50000 }),
        makeRule({
          id: '88888888-8888-4888-8888-888888888802',
          effectiveFrom: '2026-12-01',
          effectiveTo: '2026-12-20',
          priceVnd: 55000,
        }),
        makeRule({
          id: '88888888-8888-4888-8888-888888888803',
          effectiveFrom: '2026-12-21',
          effectiveTo: '2026-12-21',
          priceVnd: 72000,
        }),
      ],
    });
    expect(price).toBe(72000);
  });

  it('ignores inactive pricing rules and matches holiday dayType', () => {
    const price = resolveMinShowtimePriceVnd({
      cinemaId: cinemaA,
      format: '3D',
      startsAt: '2026-12-25T19:00:00+07:00',
      holidayDates: holidays,
      pricingRules: [
        makeRule({ format: '3D', dayType: 'holiday', priceVnd: 90000, isActive: false }),
        makeRule({
          id: '88888888-8888-4888-8888-888888888802',
          format: '3D',
          dayType: 'holiday',
          priceVnd: 130000,
          isActive: true,
        }),
      ],
    });
    expect(price).toBe(130000);
  });

  it('returns undefined when no active rule matches format/dayType', () => {
    const price = resolveMinShowtimePriceVnd({
      cinemaId: cinemaA,
      format: 'IMAX',
      startsAt: '2026-12-21T14:00:00+07:00',
      holidayDates: holidays,
      pricingRules: [makeRule({ format: '2D', priceVnd: 75000 })],
    });
    expect(price).toBeUndefined();
  });
});

describe('validation helper', () => {
  it('parses valid input and applies schema defaults', () => {
    expect(parseWithSchema(CinemaListQuerySchema, {})).toEqual({
      page: 1,
      pageSize: 20,
    });
  });

  it('parses valid coerced pagination and boolean flags', () => {
    expect(
      parseWithSchema(CinemaListQuerySchema, { page: '2', pageSize: '15', isActive: 'true' }),
    ).toEqual({
      page: 2,
      pageSize: 15,
      isActive: true,
    });
  });

  it('throws 400 VALIDATION_ERROR with field path details on nested invalid values', () => {
    try {
      parseWithSchema(CinemaListQuerySchema, { pageSize: '101' }, 'Invalid cinema query');
      expect.fail('Expected parseWithSchema to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appError = error as AppError;
      expect(appError.statusCode).toBe(400);
      expect(appError.code).toBe('VALIDATION_ERROR');
      expect(appError.publicMessage).toBe('Invalid cinema query');
      expect(appError.details?.[0]?.path).toBe('pageSize');
    }
  });

  it('uses default error message when omitted', () => {
    try {
      parseWithSchema(CinemaListQuerySchema, { page: '0' });
      expect.fail('Expected parseWithSchema to throw');
    } catch (error) {
      const appError = error as AppError;
      expect(appError.publicMessage).toBe('Request validation failed');
    }
  });

  it('maps root-level schema errors to path "root"', () => {
    try {
      parseWithSchema(UuidSchema, 'not-a-uuid');
      expect.fail('Expected parseWithSchema to throw');
    } catch (error) {
      const appError = error as AppError;
      expect(appError.details).toEqual([
        expect.objectContaining({
          path: 'root',
        }),
      ]);
    }
  });

  it('serializes AppError validation details cleanly into JSON response body', () => {
    const err = new AppError(400, 'VALIDATION_ERROR', 'Bad input', [
      { path: 'q', message: 'Required' },
    ]);
    expect(err.toResponseBody('req-123')).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Bad input',
        details: [{ path: 'q', message: 'Required' }],
      },
      requestId: 'req-123',
    });
  });

  it('rejects non-boolean isActive values', () => {
    expect(() => parseWithSchema(CinemaListQuerySchema, { isActive: 'maybe' })).toThrow(AppError);
  });

  it('rejects oversized q strings', () => {
    expect(() => parseWithSchema(CinemaListQuerySchema, { q: 'x'.repeat(151) })).toThrow(AppError);
  });
});
