import type { DayType, TimeSlot } from '@ctbs/shared';

export const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface UtcDateRange {
  startIso: string;
  endIso: string;
}

export interface VnDateParts {
  date: string;
  hour: number;
  dayOfWeek: number;
}

/**
 * Convert a Vietnam calendar date (YYYY-MM-DD) into a half-open UTC ISO range [startIso, endIso)
 * suitable for sargable B-tree timestamp comparisons.
 */
export function vnDateToUtcRange(dateStr: string): UtcDateRange {
  const startMs = Date.parse(`${dateStr}T00:00:00+07:00`);
  if (Number.isNaN(startMs)) {
    throw new Error(`Invalid Vietnam calendar date: ${dateStr}`);
  }
  const endMs = startMs + 24 * 60 * 60 * 1000;
  return {
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
}

/**
 * Extract Vietnam (UTC+7) calendar date, hour (0-23), and day of week (0=Sun..6=Sat)
 * from a UTC Date or ISO timestamp.
 */
export function getVnDateParts(startsAt: Date | string): VnDateParts {
  const utcMs = startsAt instanceof Date ? startsAt.getTime() : Date.parse(startsAt);
  if (Number.isNaN(utcMs)) {
    throw new Error(`Invalid timestamp: ${String(startsAt)}`);
  }

  const vnDate = new Date(utcMs + VN_OFFSET_MS);
  const year = vnDate.getUTCFullYear();
  const month = String(vnDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vnDate.getUTCDate()).padStart(2, '0');

  return {
    date: `${year}-${month}-${day}`,
    hour: vnDate.getUTCHours(),
    dayOfWeek: vnDate.getUTCDay(),
  };
}

/**
 * Classify a showtime start timestamp into a Vietnam local time slot:
 * morning (06:00-11:59), afternoon (12:00-16:59), evening (17:00-21:59), late_night (22:00-05:59).
 */
export function classifyVnTimeSlot(startsAt: Date | string): Exclude<TimeSlot, 'all_day'> {
  const { hour } = getVnDateParts(startsAt);
  if (hour >= 6 && hour < 12) {
    return 'morning';
  }
  if (hour >= 12 && hour < 17) {
    return 'afternoon';
  }
  if (hour >= 17 && hour < 22) {
    return 'evening';
  }
  return 'late_night';
}

/**
 * Classify a showtime start timestamp into holiday, weekend, or weekday in Asia/Ho_Chi_Minh.
 */
export function classifyVnDayType(
  startsAt: Date | string,
  holidayDates: ReadonlySet<string>,
): DayType {
  const { date, dayOfWeek } = getVnDateParts(startsAt);
  if (holidayDates.has(date)) {
    return 'holiday';
  }
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    return 'weekend';
  }
  return 'weekday';
}
