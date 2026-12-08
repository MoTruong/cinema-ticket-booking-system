const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';

const vndFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
});

const dateFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VN_TIMEZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const timeFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VN_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  // h23 instead of hour12:false — the latter renders midnight as "24:00" in some engines
  hourCycle: 'h23',
});

const weekdayFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VN_TIMEZONE,
  weekday: 'long',
});

const toDate = (value: string | Date) => (typeof value === 'string' ? new Date(value) : value);

/** Format an integer VND amount (e.g. `95.000 ₫`). */
export function formatVnd(amount: number): string {
  return vndFormatter.format(amount);
}

/** Format an ISO date/timestamp in Asia/Ho_Chi_Minh (`20/12/2026`). */
export function formatVnDate(value: string | Date): string {
  return dateFormatter.format(toDate(value));
}

/** Format an ISO timestamp as 24h time in Asia/Ho_Chi_Minh (`19:30`). */
export function formatVnTime(value: string | Date): string {
  return timeFormatter.format(toDate(value));
}

/** Day and month only, for compact date pickers (`20/12`). */
export function formatVnDayMonth(value: string | Date): string {
  return formatVnDate(value).slice(0, 5);
}

/** Vietnamese weekday name in Asia/Ho_Chi_Minh (`Chủ Nhật`). */
export function formatVnWeekday(value: string | Date): string {
  return weekdayFormatter.format(toDate(value));
}

/** Full showtime label (`19:30 · Chủ Nhật, 20/12/2026`). */
export function formatVnShowtime(value: string | Date): string {
  const date = toDate(value);
  return `${formatVnTime(date)} · ${formatVnWeekday(date)}, ${formatVnDate(date)}`;
}
