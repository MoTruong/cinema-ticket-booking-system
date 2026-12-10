import { SEAT_TYPES, type PricingRule, type ScreenFormat } from '@ctbs/shared';
import { classifyVnDayType, classifyVnTimeSlot, getVnDateParts } from './time-slot.js';

export interface ResolveMinPriceParams {
  cinemaId: string;
  format: ScreenFormat;
  startsAt: Date | string;
  pricingRules: readonly PricingRule[];
  holidayDates: ReadonlySet<string>;
}

function compareRulePrecedence(
  a: PricingRule,
  b: PricingRule,
  timeSlot: Exclude<PricingRule['timeSlot'], 'all_day'>,
): number {
  const aCinemaScore = a.cinemaId !== null ? 1 : 0;
  const bCinemaScore = b.cinemaId !== null ? 1 : 0;
  if (aCinemaScore !== bCinemaScore) {
    return bCinemaScore - aCinemaScore;
  }

  const aSlotScore = a.timeSlot === timeSlot ? 1 : 0;
  const bSlotScore = b.timeSlot === timeSlot ? 1 : 0;
  if (aSlotScore !== bSlotScore) {
    return bSlotScore - aSlotScore;
  }

  if (a.priority !== b.priority) {
    return b.priority - a.priority;
  }

  return a.id.localeCompare(b.id);
}

/**
 * Resolve the minimum active ticket price (VND) across all seat types for a showtime
 * using Vietnam local date/dayType/timeSlot and pricing rule precedence.
 */
export function resolveMinShowtimePriceVnd(params: ResolveMinPriceParams): number | undefined {
  const { cinemaId, format, startsAt, pricingRules, holidayDates } = params;
  const { date } = getVnDateParts(startsAt);
  const dayType = classifyVnDayType(startsAt, holidayDates);
  const timeSlot = classifyVnTimeSlot(startsAt);

  const eligibleRules = pricingRules.filter(
    (rule) =>
      rule.isActive &&
      rule.format === format &&
      rule.dayType === dayType &&
      (rule.timeSlot === timeSlot || rule.timeSlot === 'all_day') &&
      rule.effectiveFrom <= date &&
      (rule.effectiveTo === null || rule.effectiveTo >= date) &&
      (rule.cinemaId === cinemaId || rule.cinemaId === null),
  );

  let minPriceVnd: number | undefined;

  for (const seatType of SEAT_TYPES) {
    const candidates = eligibleRules
      .filter((rule) => rule.seatType === seatType)
      .sort((a, b) => compareRulePrecedence(a, b, timeSlot));

    const winner = candidates[0];
    if (winner && (minPriceVnd === undefined || winner.priceVnd < minPriceVnd)) {
      minPriceVnd = winner.priceVnd;
    }
  }

  return minPriceVnd;
}
