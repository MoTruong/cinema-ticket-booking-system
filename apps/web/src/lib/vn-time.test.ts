import { describe, expect, it } from 'vitest';
import { getTimeSlot, nextVnDates, vnDateKey } from './vn-time';

describe('vn-time', () => {
  it('maps showtimes to the time slot boundaries in Vietnam time', () => {
    expect(getTimeSlot('2026-12-12T06:00:00+07:00')).toBe('morning');
    expect(getTimeSlot('2026-12-12T11:59:00+07:00')).toBe('morning');
    expect(getTimeSlot('2026-12-12T12:00:00+07:00')).toBe('afternoon');
    expect(getTimeSlot('2026-12-12T17:00:00+07:00')).toBe('evening');
    expect(getTimeSlot('2026-12-12T22:00:00+07:00')).toBe('late_night');
    expect(getTimeSlot('2026-12-12T00:30:00+07:00')).toBe('late_night');
    // 23:30 UTC is 06:30 the next morning in Vietnam
    expect(getTimeSlot('2026-12-11T23:30:00Z')).toBe('morning');
  });

  it('uses the Vietnam calendar date, not the UTC one', () => {
    expect(vnDateKey('2026-12-11T18:00:00Z')).toBe('2026-12-12');
    expect(nextVnDates(3, new Date('2026-12-31T20:00:00Z'))).toEqual([
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
  });
});
