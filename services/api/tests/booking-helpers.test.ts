import { describe, expect, it } from 'vitest';
import {
  buildTicketQrCode,
  evaluateBookingCancellationPolicy,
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
