import type { PricingRule } from '@ctbs/shared';
import { describe, expect, it } from 'vitest';
import { parseSeatHoldPolicy } from '../src/config/env.js';
import { AppError } from '../src/lib/errors.js';
import { validateSeatSelection, type SeatLayoutNode } from '../src/lib/orphan-seat.js';
import {
  resolveMinShowtimePriceVnd,
  resolveSeatPriceVnd,
  resolveShowtimeSeatPricesVnd,
} from '../src/lib/pricing-resolver.js';
import {
  assertValidShowtimeStatusTransition,
  canTransitionShowtimeStatus,
} from '../src/lib/showtime-status.js';
import {
  classifyVnDayType,
  classifyVnTimeSlot,
  getVnDateParts,
  vnDateToUtcRange,
} from '../src/lib/time-slot.js';

function makeRowSeats(
  rowLabel: string,
  gridRow: number,
  options: {
    leftCols?: number[];
    rightCols?: number[];
    occupiedCodes?: string[];
    coupleCols?: number[];
  } = {},
): SeatLayoutNode[] {
  const leftCols = options.leftCols ?? [0, 1, 2, 3, 4, 5];
  const rightCols = options.rightCols ?? [7, 8, 9, 10, 11, 12];
  const occupied = new Set(options.occupiedCodes ?? []);
  const coupleCols = new Set(options.coupleCols ?? []);

  const allCols = [...leftCols, ...rightCols];
  return allCols.map((gridCol, index) => {
    const seatNumber = index + 1;
    const seatCode = `${rowLabel}${seatNumber}`;
    const isCouple = coupleCols.has(gridCol);
    const pairIndex = Math.ceil(seatNumber / 2);
    return {
      seatId: `seat-${seatCode}`,
      rowLabel,
      seatCode,
      gridRow,
      gridCol,
      seatType: isCouple ? 'couple' : 'standard',
      pairGroupCode: isCouple ? `${rowLabel}-P${pairIndex}` : null,
      isOccupiedByOther: occupied.has(seatCode),
    };
  });
}

function makePricingRule(overrides: Partial<PricingRule> = {}): PricingRule {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Base rule',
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

describe('orphan-seat & couple-pair validation rules', () => {
  it('allows selecting a single seat directly at the left edge without leaving an orphan', () => {
    const seats = makeRowSeats('A', 0);
    expect(validateSeatSelection(seats, ['seat-A1'])).toBeNull();
  });

  it('allows selecting a pair in the middle when at least two seats remain on both sides', () => {
    const seats = makeRowSeats('A', 0);
    expect(validateSeatSelection(seats, ['seat-A3', 'seat-A4'])).toBeNull();
  });

  it('allows selecting an entire contiguous block across the aisle independently', () => {
    const seats = makeRowSeats('A', 0, {
      leftCols: [0, 1],
      rightCols: [3, 4],
    });
    expect(validateSeatSelection(seats, ['seat-A1', 'seat-A2'])).toBeNull();
  });

  it('allows selecting adjacent seats on opposite sides of an aisle without false orphan errors', () => {
    const seats = makeRowSeats('A', 0);
    // A6 (col 5) is at the left-aisle edge and A7 (col 7) is at the right-aisle edge.
    expect(validateSeatSelection(seats, ['seat-A6', 'seat-A7'])).toBeNull();
  });

  it('allows filling a pre-existing single orphan seat next to an occupied seat', () => {
    const seats = makeRowSeats('A', 0, { occupiedCodes: ['A1', 'A3'] });
    expect(validateSeatSelection(seats, ['seat-A2'])).toBeNull();
  });

  it('does not falsely blame user when an untouched pre-existing orphan exists elsewhere in the same block', () => {
    const seats = makeRowSeats('A', 0, { occupiedCodes: ['A2'] });
    // A1 is already orphaned by A2; user selects A5, A6 at the aisle edge -> valid.
    expect(validateSeatSelection(seats, ['seat-A5', 'seat-A6'])).toBeNull();
  });

  it('rejects leaving a single orphan seat at the left row edge', () => {
    const seats = makeRowSeats('A', 0);
    const violation = validateSeatSelection(seats, ['seat-A2']);
    expect(violation?.code).toBe('ORPHAN_SEAT_VIOLATION');
    expect(violation?.message).toContain('A1');
  });

  it('rejects leaving a single orphan seat next to the aisle', () => {
    const seats = makeRowSeats('A', 0);
    const violation = validateSeatSelection(seats, ['seat-A5']);
    expect(violation?.code).toBe('ORPHAN_SEAT_VIOLATION');
    expect(violation?.message).toContain('A6');
  });

  it('rejects leaving a single orphan seat sandwiched between two newly selected seats', () => {
    const seats = makeRowSeats('A', 0);
    const violation = validateSeatSelection(seats, ['seat-A1', 'seat-A3']);
    expect(violation?.code).toBe('ORPHAN_SEAT_VIOLATION');
    expect(violation?.message).toContain('A2');
  });

  it('rejects leaving a single orphan seat sandwiched between an occupied seat and a selected seat', () => {
    const seats = makeRowSeats('A', 0, { occupiedCodes: ['A1'] });
    const violation = validateSeatSelection(seats, ['seat-A3']);
    expect(violation?.code).toBe('ORPHAN_SEAT_VIOLATION');
    expect(violation?.message).toContain('A2');
  });

  it('rejects leaving an orphan seat at the right edge of the right-hand block', () => {
    const seats = makeRowSeats('A', 0);
    const violation = validateSeatSelection(seats, ['seat-A11']);
    expect(violation?.code).toBe('ORPHAN_SEAT_VIOLATION');
    expect(violation?.message).toContain('A12');
  });

  it('allows selecting a complete couple pair and rejects selecting only half a couple pair', () => {
    const seats = makeRowSeats('H', 7, {
      leftCols: [0, 1, 2, 3],
      rightCols: [],
      coupleCols: [0, 1, 2, 3],
    });
    expect(validateSeatSelection(seats, ['seat-H1', 'seat-H2'])).toBeNull();

    const violation = validateSeatSelection(seats, ['seat-H1']);
    expect(violation?.code).toBe('INCOMPLETE_COUPLE_SEAT');
    expect(violation?.message).toMatch(/couple/i);
  });

  it('treats an empty selection as valid no-op', () => {
    const seats = makeRowSeats('A', 0);
    expect(validateSeatSelection(seats, [])).toBeNull();
  });
});

describe('pricing-resolver & Vietnam time-slot rules', () => {
  const cinemaA = '11111111-1111-4111-8111-111111111101';
  const cinemaB = '11111111-1111-4111-8111-111111111102';
  const holidays = new Set(['2026-12-25']);

  it('resolves all three seat types for a weekday showtime', () => {
    const rules: PricingRule[] = [
      makePricingRule({ id: 'r1', seatType: 'standard', priceVnd: 75000 }),
      makePricingRule({ id: 'r2', seatType: 'vip', priceVnd: 95000 }),
      makePricingRule({ id: 'r3', seatType: 'couple', priceVnd: 105000 }),
    ];

    const prices = resolveShowtimeSeatPricesVnd({
      cinemaId: cinemaA,
      format: '2D',
      startsAt: '2026-12-21T19:30:00+07:00', // Monday evening
      pricingRules: rules,
      holidayDates: holidays,
    });

    expect(prices).toEqual({
      standard: 75000,
      vip: 95000,
      couple: 105000,
    });
  });

  it('gives cinema-specific rule higher precedence than global default rule', () => {
    const rules: PricingRule[] = [
      makePricingRule({ id: 'global', cinemaId: null, priceVnd: 75000, priority: 90 }),
      makePricingRule({ id: 'local', cinemaId: cinemaA, priceVnd: 60000, priority: 1 }),
    ];

    const priceA = resolveSeatPriceVnd({
      cinemaId: cinemaA,
      format: '2D',
      seatType: 'standard',
      startsAt: '2026-12-21T14:00:00+07:00',
      pricingRules: rules,
      holidayDates: holidays,
    });
    const priceB = resolveSeatPriceVnd({
      cinemaId: cinemaB,
      format: '2D',
      seatType: 'standard',
      startsAt: '2026-12-21T14:00:00+07:00',
      pricingRules: rules,
      holidayDates: holidays,
    });

    expect(priceA).toBe(60000);
    expect(priceB).toBe(75000);
  });

  it('prefers exact timeSlot match over all_day within the same cinema scope', () => {
    const rules: PricingRule[] = [
      makePricingRule({ id: 'all', timeSlot: 'all_day', priceVnd: 75000, priority: 50 }),
      makePricingRule({ id: 'morning', timeSlot: 'morning', priceVnd: 55000, priority: 5 }),
    ];

    expect(
      resolveSeatPriceVnd({
        cinemaId: cinemaA,
        format: '2D',
        seatType: 'standard',
        startsAt: '2026-12-21T09:30:00+07:00',
        pricingRules: rules,
        holidayDates: holidays,
      }),
    ).toBe(55000);
  });

  it('uses priority to break ties at equal cinema scope and timeSlot specificity', () => {
    const rules: PricingRule[] = [
      makePricingRule({ id: 'low', priceVnd: 80000, priority: 10 }),
      makePricingRule({ id: 'high', priceVnd: 69000, priority: 40 }),
    ];

    expect(
      resolveSeatPriceVnd({
        cinemaId: cinemaA,
        format: '2D',
        seatType: 'standard',
        startsAt: '2026-12-21T15:00:00+07:00',
        pricingRules: rules,
        holidayDates: holidays,
      }),
    ).toBe(69000);
  });

  it('classifies Vietnam weekend and holiday accurately across UTC midnight boundaries', () => {
    const rules: PricingRule[] = [
      makePricingRule({ id: 'wd', dayType: 'weekday', priceVnd: 75000 }),
      makePricingRule({ id: 'we', dayType: 'weekend', priceVnd: 90000 }),
      makePricingRule({ id: 'hol', dayType: 'holiday', priceVnd: 100000 }),
    ];

    // 2026-12-24 18:00 UTC === 2026-12-25 01:00+07:00 (Christmas holiday in VN!)
    expect(
      resolveSeatPriceVnd({
        cinemaId: cinemaA,
        format: '2D',
        seatType: 'standard',
        startsAt: '2026-12-24T18:00:00Z',
        pricingRules: rules,
        holidayDates: holidays,
      }),
    ).toBe(100000);

    // Saturday in VN: 2026-12-19 10:00+07:00
    expect(
      resolveSeatPriceVnd({
        cinemaId: cinemaA,
        format: '2D',
        seatType: 'standard',
        startsAt: '2026-12-19T10:00:00+07:00',
        pricingRules: rules,
        holidayDates: holidays,
      }),
    ).toBe(90000);
  });

  it('ignores inactive rules and rules outside effectiveFrom/effectiveTo dates', () => {
    const rules: PricingRule[] = [
      makePricingRule({ id: 'inactive', isActive: false, priceVnd: 10000 }),
      makePricingRule({
        id: 'expired',
        effectiveFrom: '2026-01-01',
        effectiveTo: '2026-12-01',
        priceVnd: 20000,
      }),
      makePricingRule({
        id: 'future',
        effectiveFrom: '2027-01-01',
        priceVnd: 30000,
      }),
      makePricingRule({
        id: 'active',
        effectiveFrom: '2026-12-01',
        effectiveTo: '2026-12-31',
        priceVnd: 82000,
      }),
    ];

    expect(
      resolveSeatPriceVnd({
        cinemaId: cinemaA,
        format: '2D',
        seatType: 'standard',
        startsAt: '2026-12-21T19:00:00+07:00',
        pricingRules: rules,
        holidayDates: holidays,
      }),
    ).toBe(82000);
  });

  it('returns undefined when no pricing rule matches the format or seatType', () => {
    const rules: PricingRule[] = [makePricingRule({ format: '2D', seatType: 'standard' })];

    expect(
      resolveSeatPriceVnd({
        cinemaId: cinemaA,
        format: 'IMAX',
        seatType: 'standard',
        startsAt: '2026-12-21T19:00:00+07:00',
        pricingRules: rules,
        holidayDates: holidays,
      }),
    ).toBeUndefined();

    expect(
      resolveMinShowtimePriceVnd({
        cinemaId: cinemaA,
        format: 'IMAX',
        startsAt: '2026-12-21T19:00:00+07:00',
        pricingRules: rules,
        holidayDates: holidays,
      }),
    ).toBeUndefined();
  });

  it('classifies Vietnam time slots and UTC date ranges accurately', () => {
    expect(classifyVnTimeSlot('2026-12-21T06:00:00+07:00')).toBe('morning');
    expect(classifyVnTimeSlot('2026-12-21T12:00:00+07:00')).toBe('afternoon');
    expect(classifyVnTimeSlot('2026-12-21T19:30:00+07:00')).toBe('evening');
    expect(classifyVnTimeSlot('2026-12-21T23:30:00+07:00')).toBe('late_night');
    expect(classifyVnTimeSlot('2026-12-22T01:00:00+07:00')).toBe('late_night');
    expect(classifyVnDayType('2026-12-25T10:00:00+07:00', holidays)).toBe('holiday');
    expect(getVnDateParts('2026-12-21T17:30:00Z')).toEqual({
      date: '2026-12-22',
      hour: 0,
      dayOfWeek: 2,
    });
    expect(vnDateToUtcRange('2026-12-21')).toEqual({
      startIso: '2026-12-20T17:00:00.000Z',
      endIso: '2026-12-21T17:00:00.000Z',
    });
  });
});

describe('showtime-status lifecycle transitions & seat-hold env policy', () => {
  it('allows draft -> on_sale and draft -> cancelled', () => {
    expect(canTransitionShowtimeStatus('draft', 'on_sale')).toBe(true);
    expect(canTransitionShowtimeStatus('draft', 'cancelled')).toBe(true);
    expect(() => assertValidShowtimeStatusTransition('draft', 'on_sale')).not.toThrow();
  });

  it('allows on_sale -> started and on_sale -> cancelled', () => {
    expect(canTransitionShowtimeStatus('on_sale', 'started')).toBe(true);
    expect(canTransitionShowtimeStatus('on_sale', 'cancelled')).toBe(true);
  });

  it('allows started -> completed', () => {
    expect(canTransitionShowtimeStatus('started', 'completed')).toBe(true);
  });

  it('rejects skipping lifecycle states such as draft -> started or draft -> completed', () => {
    expect(canTransitionShowtimeStatus('draft', 'started')).toBe(false);
    expect(canTransitionShowtimeStatus('draft', 'completed')).toBe(false);
    expect(() => assertValidShowtimeStatusTransition('draft', 'started')).toThrowError(AppError);
  });

  it('rejects backward transitions such as on_sale -> draft or started -> on_sale', () => {
    expect(canTransitionShowtimeStatus('on_sale', 'draft')).toBe(false);
    expect(canTransitionShowtimeStatus('started', 'on_sale')).toBe(false);
    expect(canTransitionShowtimeStatus('started', 'cancelled')).toBe(false);
  });

  it('treats completed and cancelled as terminal states', () => {
    expect(canTransitionShowtimeStatus('completed', 'on_sale')).toBe(false);
    expect(canTransitionShowtimeStatus('completed', 'cancelled')).toBe(false);
    expect(canTransitionShowtimeStatus('cancelled', 'draft')).toBe(false);
    expect(canTransitionShowtimeStatus('cancelled', 'on_sale')).toBe(false);
  });

  it('rejects self-transitions', () => {
    expect(canTransitionShowtimeStatus('on_sale', 'on_sale')).toBe(false);
    expect(() => assertValidShowtimeStatusTransition('on_sale', 'on_sale')).toThrowError(
      /INVALID_STATUS_TRANSITION|Cannot transition/,
    );
  });

  it('parses seat-hold policy defaults and rejects invalid values fail-fast', () => {
    expect(parseSeatHoldPolicy({})).toEqual({
      holdTtlSeconds: 600,
      rateLimitWindowMs: 60_000,
      rateLimitMax: 20,
      maxActiveSeatsPerUser: 8,
      maxActiveSeatsPerIp: 16,
    });
    expect(() => parseSeatHoldPolicy({ SEAT_HOLD_TTL_SECONDS: '0' })).toThrow(
      /SEAT_HOLD_TTL_SECONDS/,
    );
  });
});
