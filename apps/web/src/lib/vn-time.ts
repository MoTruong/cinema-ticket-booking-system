const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';

// en-CA prints dates as YYYY-MM-DD, the same shape the API uses for `date` query params
const dateKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: VN_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const hourFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: VN_TIMEZONE,
  hour: '2-digit',
  hourCycle: 'h23',
});

export type TimeSlot = 'morning' | 'afternoon' | 'evening' | 'late_night';

export const TIME_SLOT_LABELS: Record<TimeSlot, string> = {
  morning: 'Sáng (06:00–11:59)',
  afternoon: 'Chiều (12:00–16:59)',
  evening: 'Tối (17:00–21:59)',
  late_night: 'Khuya (22:00–05:59)',
};

/** Calendar date in Asia/Ho_Chi_Minh as `YYYY-MM-DD`. */
export function vnDateKey(value: string | Date): string {
  return dateKeyFormatter.format(typeof value === 'string' ? new Date(value) : value);
}

/** The next `count` dates starting today in Asia/Ho_Chi_Minh, as `YYYY-MM-DD`. */
export function nextVnDates(count: number, now: Date = new Date()): string[] {
  // Vietnam has no DST, so adding whole days to midnight UTC of the VN date is exact
  const start = Date.parse(`${vnDateKey(now)}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) =>
    new Date(start + i * 86_400_000).toISOString().slice(0, 10),
  );
}

/** Time slot of a showtime, using the boundaries in docs/database-erd.md (`time_slot`). */
export function getTimeSlot(value: string | Date): TimeSlot {
  const hour = Number(hourFormatter.format(typeof value === 'string' ? new Date(value) : value));
  if (hour >= 6 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'late_night';
}
