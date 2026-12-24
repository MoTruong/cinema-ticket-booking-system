import { describe, expect, it } from 'vitest';
import {
  buildTicketQrCode,
  evaluateBookingCancellationPolicy,
  evaluateTicketCheckInPolicy,
  generateBookingCode,
  generateGuestManageToken,
  hashGuestManageToken,
  maskCustomerEmail,
  maskCustomerName,
  maskCustomerPhone,
  verifyGuestManageToken,
} from '../src/lib/booking-helpers.js';

describe('booking-helpers pure module', () => {
  it('generateBookingCode formats CNM-XXXXXXXX using unambiguous characters', () => {
    const code = generateBookingCode();
    expect(code).toMatch(/^CNM-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/);
  });

  it('generateBookingCode uses supplied random bytes deterministically', () => {
    const deterministic = generateBookingCode(() => Buffer.from([0, 1, 2, 3, 4, 5, 6, 7]));
    expect(deterministic).toBe('CNM-23456789');
  });

  it('generateGuestManageToken + verifyGuestManageToken succeed for matching token and reject mismatches', () => {
    const { rawToken, tokenHash } = generateGuestManageToken();
    expect(rawToken.startsWith('gst_')).toBe(true);
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashGuestManageToken(rawToken)).toBe(tokenHash);
    expect(verifyGuestManageToken(rawToken, tokenHash)).toBe(true);
    expect(verifyGuestManageToken(`${rawToken}x`, tokenHash)).toBe(false);
    expect(verifyGuestManageToken('', tokenHash)).toBe(false);
    expect(verifyGuestManageToken(rawToken, 'not-a-sha256-hex')).toBe(false);
  });

  it('hashGuestManageToken throws on blank token', () => {
    expect(() => hashGuestManageToken('   ')).toThrow(/non-empty/);
  });

  it('buildTicketQrCode constructs non-PII QR payloads and rejects empty inputs', () => {
    expect(buildTicketQrCode('cnm-8x4k2p9q', 'e5')).toBe('QR-CNM-8X4K2P9Q-E5');
    expect(() => buildTicketQrCode('', 'A1')).toThrow();
    expect(() => buildTicketQrCode('AB', '1')).toThrow(/at least 8/);
  });

  it('maskCustomerName masks ASCII and Vietnamese Unicode names cleanly', () => {
    expect(maskCustomerName('Nguyen Van A')).toBe('N***** V** *');
    expect(maskCustomerName('Phạm   Minh  Trường')).toBe('P*** M*** T*****');
    expect(maskCustomerName('   ')).toBe('***');
  });

  it('maskCustomerEmail preserves domain and masks local part by length', () => {
    expect(maskCustomerEmail('a@example.com')).toBe('***@example.com');
    expect(maskCustomerEmail('ab@example.com')).toBe('a***@example.com');
    expect(maskCustomerEmail('customer@example.com')).toBe('cu***@example.com');
    expect(maskCustomerEmail('invalid-email')).toBe('***');
  });

  it('maskCustomerPhone masks short and standard phone numbers', () => {
    expect(maskCustomerPhone('1234')).toBe('***');
    expect(maskCustomerPhone('123456')).toBe('12***56');
    expect(maskCustomerPhone('0901234567')).toBe('090***4567');
  });

  it('evaluateBookingCancellationPolicy allows pending_payment and confirmed bookings before cutoff', () => {
    const now = new Date('2026-12-20T10:00:00.000Z');
    const startsAt = '2026-12-20T14:00:00.000Z';

    expect(
      evaluateBookingCancellationPolicy({
        bookingStatus: 'pending_payment',
        showtimeStatus: 'on_sale',
        showtimeStartsAt: startsAt,
        hasCheckedInSeat: false,
        now,
      }),
    ).toEqual({ allowed: true });

    expect(
      evaluateBookingCancellationPolicy({
        bookingStatus: 'confirmed',
        showtimeStatus: 'on_sale',
        showtimeStartsAt: startsAt,
        hasCheckedInSeat: false,
        now,
        minHoursBeforeShowtime: 2,
      }),
    ).toEqual({ allowed: true });
  });

  it('evaluateBookingCancellationPolicy rejects non-cancellable statuses, checked-in tickets, started shows, and cutoff violations', () => {
    const now = new Date('2026-12-20T10:00:00.000Z');

    expect(
      evaluateBookingCancellationPolicy({
        bookingStatus: 'cancelled',
        showtimeStatus: 'on_sale',
        showtimeStartsAt: '2026-12-20T16:00:00.000Z',
        hasCheckedInSeat: false,
        now,
      }),
    ).toMatchObject({ allowed: false, code: 'BOOKING_NOT_CANCELLABLE' });

    expect(
      evaluateBookingCancellationPolicy({
        bookingStatus: 'confirmed',
        showtimeStatus: 'on_sale',
        showtimeStartsAt: '2026-12-20T16:00:00.000Z',
        hasCheckedInSeat: true,
        now,
      }),
    ).toMatchObject({ allowed: false, code: 'TICKET_ALREADY_CHECKED_IN' });

    expect(
      evaluateBookingCancellationPolicy({
        bookingStatus: 'confirmed',
        showtimeStatus: 'started',
        showtimeStartsAt: '2026-12-20T16:00:00.000Z',
        hasCheckedInSeat: false,
        now,
      }),
    ).toMatchObject({ allowed: false, code: 'SHOWTIME_ALREADY_STARTED' });

    expect(
      evaluateBookingCancellationPolicy({
        bookingStatus: 'confirmed',
        showtimeStatus: 'on_sale',
        showtimeStartsAt: '2026-12-20T11:30:00.000Z',
        hasCheckedInSeat: false,
        now,
        minHoursBeforeShowtime: 2,
      }),
    ).toMatchObject({ allowed: false, code: 'CANCELLATION_CUTOFF_PASSED' });
  });
});

describe('evaluateTicketCheckInPolicy pure function', () => {
  const baseStartsAt = '2026-12-20T19:00:00.000Z';
  const baseEndsAt = '2026-12-20T21:30:00.000Z';

  it('allows on_sale showtime at exact -30m boundary and during screening', () => {
    expect(
      evaluateTicketCheckInPolicy({
        bookingStatus: 'confirmed',
        seatStatus: 'confirmed',
        checkedInAt: null,
        showtimeStatus: 'on_sale',
        showtimeStartsAt: baseStartsAt,
        showtimeEndsAt: baseEndsAt,
        now: new Date('2026-12-20T18:30:00.000Z'),
      }),
    ).toEqual({ allowed: true });

    expect(
      evaluateTicketCheckInPolicy({
        bookingStatus: 'confirmed',
        seatStatus: 'confirmed',
        checkedInAt: null,
        showtimeStatus: 'on_sale',
        showtimeStartsAt: baseStartsAt,
        showtimeEndsAt: baseEndsAt,
        now: new Date('2026-12-20T21:29:59.999Z'),
      }),
    ).toEqual({ allowed: true });
  });

  it('rejects on_sale showtime before the 30-minute window opens (-31m)', () => {
    expect(
      evaluateTicketCheckInPolicy({
        bookingStatus: 'confirmed',
        seatStatus: 'confirmed',
        checkedInAt: null,
        showtimeStatus: 'on_sale',
        showtimeStartsAt: baseStartsAt,
        showtimeEndsAt: baseEndsAt,
        now: new Date('2026-12-20T18:29:00.000Z'),
      }),
    ).toMatchObject({ allowed: false, code: 'CHECK_IN_WINDOW_NOT_OPEN' });
  });

  it('allows started showtime before endsAt even when started early', () => {
    expect(
      evaluateTicketCheckInPolicy({
        bookingStatus: 'confirmed',
        seatStatus: 'confirmed',
        checkedInAt: null,
        showtimeStatus: 'started',
        showtimeStartsAt: baseStartsAt,
        showtimeEndsAt: baseEndsAt,
        now: new Date('2026-12-20T18:00:00.000Z'),
      }),
    ).toEqual({ allowed: true });
  });

  it('rejects when now >= endsAt or timestamps are invalid', () => {
    expect(
      evaluateTicketCheckInPolicy({
        bookingStatus: 'confirmed',
        seatStatus: 'confirmed',
        checkedInAt: null,
        showtimeStatus: 'started',
        showtimeStartsAt: baseStartsAt,
        showtimeEndsAt: baseEndsAt,
        now: new Date('2026-12-20T21:30:00.000Z'),
      }),
    ).toMatchObject({ allowed: false, code: 'CHECK_IN_WINDOW_CLOSED' });

    expect(
      evaluateTicketCheckInPolicy({
        bookingStatus: 'confirmed',
        seatStatus: 'confirmed',
        checkedInAt: null,
        showtimeStatus: 'on_sale',
        showtimeStartsAt: 'not-a-date',
        showtimeEndsAt: baseEndsAt,
        now: new Date('2026-12-20T19:00:00.000Z'),
      }),
    ).toMatchObject({ allowed: false, code: 'CHECK_IN_WINDOW_CLOSED' });
  });

  it('rejects draft, cancelled, and completed showtimes', () => {
    const now = new Date('2026-12-20T19:00:00.000Z');
    expect(
      evaluateTicketCheckInPolicy({
        bookingStatus: 'confirmed',
        seatStatus: 'confirmed',
        checkedInAt: null,
        showtimeStatus: 'draft',
        showtimeStartsAt: baseStartsAt,
        showtimeEndsAt: baseEndsAt,
        now,
      }),
    ).toMatchObject({ allowed: false, code: 'SHOWTIME_NOT_OPEN_FOR_CHECK_IN' });

    expect(
      evaluateTicketCheckInPolicy({
        bookingStatus: 'confirmed',
        seatStatus: 'confirmed',
        checkedInAt: null,
        showtimeStatus: 'cancelled',
        showtimeStartsAt: baseStartsAt,
        showtimeEndsAt: baseEndsAt,
        now,
      }),
    ).toMatchObject({ allowed: false, code: 'SHOWTIME_CANCELLED' });

    expect(
      evaluateTicketCheckInPolicy({
        bookingStatus: 'confirmed',
        seatStatus: 'confirmed',
        checkedInAt: null,
        showtimeStatus: 'completed',
        showtimeStartsAt: baseStartsAt,
        showtimeEndsAt: baseEndsAt,
        now,
      }),
    ).toMatchObject({ allowed: false, code: 'SHOWTIME_ALREADY_COMPLETED' });
  });

  it('rejects cancelled booking or cancelled seat with TICKET_CANCELLED', () => {
    const now = new Date('2026-12-20T19:00:00.000Z');
    expect(
      evaluateTicketCheckInPolicy({
        bookingStatus: 'cancelled',
        seatStatus: 'confirmed',
        checkedInAt: null,
        showtimeStatus: 'on_sale',
        showtimeStartsAt: baseStartsAt,
        showtimeEndsAt: baseEndsAt,
        now,
      }),
    ).toMatchObject({ allowed: false, code: 'TICKET_CANCELLED' });

    expect(
      evaluateTicketCheckInPolicy({
        bookingStatus: 'confirmed',
        seatStatus: 'cancelled',
        checkedInAt: null,
        showtimeStatus: 'on_sale',
        showtimeStartsAt: baseStartsAt,
        showtimeEndsAt: baseEndsAt,
        now,
      }),
    ).toMatchObject({ allowed: false, code: 'TICKET_CANCELLED' });
  });

  it('rejects pending_payment, expired, and refunded bookings/seats with BOOKING_NOT_CONFIRMED', () => {
    const now = new Date('2026-12-20T19:00:00.000Z');
    for (const status of ['pending_payment', 'expired', 'refunded'] as const) {
      expect(
        evaluateTicketCheckInPolicy({
          bookingStatus: status,
          seatStatus: status,
          checkedInAt: null,
          showtimeStatus: 'on_sale',
          showtimeStartsAt: baseStartsAt,
          showtimeEndsAt: baseEndsAt,
          now,
        }),
      ).toMatchObject({ allowed: false, code: 'BOOKING_NOT_CONFIRMED' });
    }
  });

  it('rejects already checked-in tickets with TICKET_ALREADY_CHECKED_IN', () => {
    expect(
      evaluateTicketCheckInPolicy({
        bookingStatus: 'confirmed',
        seatStatus: 'confirmed',
        checkedInAt: '2026-12-20T18:45:00.000Z',
        showtimeStatus: 'on_sale',
        showtimeStartsAt: baseStartsAt,
        showtimeEndsAt: baseEndsAt,
        now: new Date('2026-12-20T19:00:00.000Z'),
      }),
    ).toMatchObject({ allowed: false, code: 'TICKET_ALREADY_CHECKED_IN' });
  });

  it('respects custom openMinutesBeforeShowtime', () => {
    expect(
      evaluateTicketCheckInPolicy({
        bookingStatus: 'confirmed',
        seatStatus: 'confirmed',
        checkedInAt: null,
        showtimeStatus: 'on_sale',
        showtimeStartsAt: baseStartsAt,
        showtimeEndsAt: baseEndsAt,
        now: new Date('2026-12-20T18:15:00.000Z'),
        openMinutesBeforeShowtime: 45,
      }),
    ).toEqual({ allowed: true });

    expect(
      evaluateTicketCheckInPolicy({
        bookingStatus: 'confirmed',
        seatStatus: 'confirmed',
        checkedInAt: null,
        showtimeStatus: 'on_sale',
        showtimeStartsAt: baseStartsAt,
        showtimeEndsAt: baseEndsAt,
        now: new Date('2026-12-20T18:14:59.000Z'),
        openMinutesBeforeShowtime: 45,
      }),
    ).toMatchObject({ allowed: false, code: 'CHECK_IN_WINDOW_NOT_OPEN' });
  });
});
