import type { DayType, PricingRule, ScreenFormat, SeatType, TimeSlot } from '@ctbs/shared';
import type { Knex } from 'knex';
import { toIsoDate, toIsoDateTime, toNullableIsoDate } from '../lib/sql.js';

export interface PricingRuleRow {
  id: string;
  name: string;
  cinema_id: string | null;
  format: ScreenFormat;
  seat_type: SeatType;
  day_type: DayType;
  time_slot: TimeSlot;
  price_vnd: number;
  effective_from: Date | string;
  effective_to: Date | string | null;
  priority: number;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface HolidayRow {
  holiday_date: Date | string;
}

export interface ActivePricingContext {
  pricingRules: PricingRule[];
  holidayDates: Set<string>;
}

export interface LoadActivePricingContextInput {
  formats: readonly ScreenFormat[];
  cinemaIds: readonly string[];
  vnDates: readonly string[];
}

/** Return the standard `pricing_rules` projection with ISO date formatting. */
export function selectPricingRuleColumns(db: Knex | Knex.Transaction) {
  return [
    'id',
    'name',
    'cinema_id',
    'format',
    'seat_type',
    'day_type',
    'time_slot',
    'price_vnd',
    db.raw("to_char(effective_from, 'YYYY-MM-DD') as effective_from"),
    db.raw("to_char(effective_to, 'YYYY-MM-DD') as effective_to"),
    'priority',
    'is_active',
    'created_at',
    'updated_at',
  ];
}

/** Map a PostgreSQL `pricing_rules` row into the shared `PricingRule` DTO. */
export function mapPricingRuleRow(row: PricingRuleRow): PricingRule {
  return {
    id: row.id,
    name: row.name,
    cinemaId: row.cinema_id,
    format: row.format,
    seatType: row.seat_type,
    dayType: row.day_type,
    timeSlot: row.time_slot,
    priceVnd: Number(row.price_vnd),
    effectiveFrom: toIsoDate(row.effective_from),
    effectiveTo: toNullableIsoDate(row.effective_to),
    priority: Number(row.priority),
    isActive: Boolean(row.is_active),
    createdAt: toIsoDateTime(row.created_at),
    updatedAt: toIsoDateTime(row.updated_at),
  };
}

/** Load active pricing rules and matching Vietnam calendar holidays in parallel. */
export async function loadActivePricingContext(
  db: Knex | Knex.Transaction,
  input: LoadActivePricingContextInput,
): Promise<ActivePricingContext> {
  const formats = [...new Set(input.formats)];
  if (formats.length === 0) {
    return { pricingRules: [], holidayDates: new Set() };
  }

  const cinemaIds = [...new Set(input.cinemaIds)];
  const vnDates = [...new Set(input.vnDates)];

  const [pricingRows, holidayRows] = await Promise.all([
    db('pricing_rules')
      .select<PricingRuleRow[]>(...selectPricingRuleColumns(db))
      .where('is_active', true)
      .whereIn('format', formats)
      .where((qb) => {
        qb.whereNull('cinema_id');
        if (cinemaIds.length > 0) {
          qb.orWhereIn('cinema_id', cinemaIds);
        }
      }),
    vnDates.length > 0
      ? db('holidays')
          .select<HolidayRow[]>(db.raw("to_char(holiday_date, 'YYYY-MM-DD') as holiday_date"))
          .whereIn('holiday_date', vnDates)
      : Promise.resolve<HolidayRow[]>([]),
  ]);

  return {
    pricingRules: pricingRows.map(mapPricingRuleRow),
    holidayDates: new Set(holidayRows.map((row) => toIsoDate(row.holiday_date))),
  };
}
