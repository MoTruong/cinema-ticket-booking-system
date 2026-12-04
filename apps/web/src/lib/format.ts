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
  hour12: false,
});

/** Format an integer VND amount (e.g. `95.000 ₫`). */
export function formatVnd(amount: number): string {
  return vndFormatter.format(amount);
}

/** Format an ISO date/timestamp in Asia/Ho_Chi_Minh (`20/12/2026`). */
export function formatVnDate(value: string | Date): string {
  return dateFormatter.format(typeof value === 'string' ? new Date(value) : value);
}

/** Format an ISO timestamp as 24h time in Asia/Ho_Chi_Minh (`19:30`). */
export function formatVnTime(value: string | Date): string {
  return timeFormatter.format(typeof value === 'string' ? new Date(value) : value);
}
