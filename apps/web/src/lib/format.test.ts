import { describe, expect, it } from 'vitest';
import {
  formatVnd,
  formatVnDate,
  formatVnDayMonth,
  formatVnShowtime,
  formatVnTime,
  formatVnWeekday,
} from './format';

// Intl puts a non-breaking space (U+00A0) before the currency sign
const plain = (s: string) => s.replace(/\u00a0/g, ' ');

describe('formatVnd', () => {
  it('formats with dot thousands separator and the dong sign', () => {
    expect(plain(formatVnd(95000))).toBe('95.000 ₫');
  });

  it('formats zero and millions', () => {
    expect(plain(formatVnd(0))).toBe('0 ₫');
    expect(plain(formatVnd(1250000))).toBe('1.250.000 ₫');
  });

  it('keeps the sign and the number together on one line', () => {
    expect(formatVnd(95000)).toContain('\u00a0');
  });

  it('rounds to whole dong, since VND has no minor unit', () => {
    expect(plain(formatVnd(95000.4))).toBe('95.000 \u20ab');
    expect(plain(formatVnd(95000.5))).toBe('95.001 \u20ab');
  });

  it('keeps the minus sign for refunds', () => {
    expect(plain(formatVnd(-95000))).toBe('-95.000 \u20ab');
  });
});

describe('date/time in Asia/Ho_Chi_Minh', () => {
  // 12:30 UTC = 19:30 in Vietnam (UTC+7)
  const iso = '2026-12-20T12:30:00Z';

  it('formats the date as dd/MM/yyyy', () => {
    expect(formatVnDate(iso)).toBe('20/12/2026');
  });

  it('formats the time as 24h HH:mm', () => {
    expect(formatVnTime(iso)).toBe('19:30');
  });

  it('accepts Date objects as well as ISO strings', () => {
    expect(formatVnDate(new Date(iso))).toBe('20/12/2026');
    expect(formatVnTime(new Date(iso))).toBe('19:30');
  });

  it('rolls over to the next Vietnamese day for late UTC times', () => {
    // 18:00 UTC on 31/12 is already 01:00 on 01/01 in Vietnam
    expect(formatVnDate('2026-12-31T18:00:00Z')).toBe('01/01/2027');
    expect(formatVnTime('2026-12-31T18:00:00Z')).toBe('01:00');
  });

  it('shows midnight as 00:00, not 24:00', () => {
    expect(formatVnTime('2026-12-20T17:00:00Z')).toBe('00:00');
  });

  it('formats day/month and weekday', () => {
    expect(formatVnDayMonth(iso)).toBe('20/12');
    expect(formatVnWeekday(iso)).toBe('Chủ Nhật');
  });

  it('builds the full showtime label', () => {
    expect(formatVnShowtime(iso)).toBe('19:30 · Chủ Nhật, 20/12/2026');
  });

  it('gives the same result for an explicit +07:00 offset', () => {
    expect(formatVnShowtime('2026-12-20T19:30:00+07:00')).toBe('19:30 · Chủ Nhật, 20/12/2026');
  });

  it('throws on an invalid date instead of printing garbage', () => {
    expect(() => formatVnDate('')).toThrow(RangeError);
    expect(() => formatVnTime('not-a-date')).toThrow(RangeError);
  });
});
