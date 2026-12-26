import { describe, expect, it } from 'vitest';
import {
  buildGuestManageUrl,
  deriveGuestManageSigningKey,
  evaluateBookingCancellationPolicy,
  evaluateTicketCheckInPolicy,
  generateBookingCode,
  generateGuestManageToken,
  generateTicketQrCode,
  hashGuestManageToken,
  issueSignedGuestManageToken,
  maskCustomerEmail,
  maskCustomerName,
  maskCustomerPhone,
  verifyGuestAccessToken,
  verifyGuestManageToken,
  verifySignedGuestManageToken,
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

  it('generateTicketQrCode produces opaque 128-bit CSPRNG payloads and rejects short buffers', () => {
    const qr1 = generateTicketQrCode();
    const qr2 = generateTicketQrCode();
    expect(qr1).toMatch(/^TKT-[0-9A-F]{32}$/);
    expect(qr2).toMatch(/^TKT-[0-9A-F]{32}$/);
    expect(qr1).not.toBe(qr2);

    const deterministic = generateTicketQrCode(() =>
      Buffer.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]),
    );
    expect(deterministic).toBe('TKT-000102030405060708090A0B0C0D0E0F');
    expect(() => generateTicketQrCode(() => Buffer.alloc(8))).toThrow(/at least 16/);
  });

  it('deriveGuestManageSigningKey requires at least 32 bytes and produces a 32-byte key', () => {
    const key1 = deriveGuestManageSigningKey('a'.repeat(32));
    const key2 = deriveGuestManageSigningKey('b'.repeat(32));
    expect(key1).toHaveLength(32);
    expect(key1.equals(key2)).toBe(false);
    expect(() => deriveGuestManageSigningKey('too-short')).toThrow(/at least 32/);
  });

  it('issueSignedGuestManageToken and verifySignedGuestManageToken support valid expiring tokens without PII', () => {
    const signingKey = deriveGuestManageSigningKey('0123456789abcdef0123456789abcdef');
    const { rawToken: checkoutToken, tokenHash } = generateGuestManageToken();
    const now = new Date('2026-12-23T10:00:00.000Z');
    const showtimeEndsAt = '2026-12-25T15:00:00.000Z';

    const issued = issueSignedGuestManageToken({
      bookingCode: 'cnm-8x4k2p9q',
      storedHash: tokenHash,
      signingKey,
      showtimeEndsAt,
      now,
      graceHoursAfterShowtime: 24,
    });

    expect(issued.rawToken.startsWith('gst_v1.')).toBe(true);
    expect(issued.rawToken.length).toBeGreaterThanOrEqual(16);
    expect(issued.rawToken.length).toBeLessThanOrEqual(256);
    expect(issued.rawToken).not.toContain('CNM-8X4K2P9Q');
    expect(issued.rawToken).not.toContain(checkoutToken);
    expect(issued.expiresAt).toBe('2026-12-26T15:00:00.000Z');

    // Valid before expiry and checkout session token remains valid
    expect(
      verifySignedGuestManageToken({
        rawToken: issued.rawToken,
        bookingCode: 'CNM-8X4K2P9Q',
        storedHash: tokenHash,
        signingKey,
        now: new Date('2026-12-26T14:59:59.000Z'),
      }),
    ).toBe(true);
    expect(
      verifyGuestAccessToken({
        rawToken: checkoutToken,
        bookingCode: 'CNM-8X4K2P9Q',
        storedHash: tokenHash,
        signingKey,
        now,
      }),
    ).toBe(true);
    expect(
      verifyGuestAccessToken({
        rawToken: issued.rawToken,
        bookingCode: 'CNM-8X4K2P9Q',
        storedHash: tokenHash,
        signingKey,
        now,
      }),
    ).toBe(true);

    // Rejected at/after expiry
    expect(
      verifySignedGuestManageToken({
        rawToken: issued.rawToken,
        bookingCode: 'CNM-8X4K2P9Q',
        storedHash: tokenHash,
        signingKey,
        now: new Date('2026-12-26T15:00:00.000Z'),
      }),
    ).toBe(false);
  });

  it('rejects tampered, wrong-key, cross-booking, and hash-mismatched signed guest tokens', () => {
    const signingKey = deriveGuestManageSigningKey('0123456789abcdef0123456789abcdef');
    const otherKey = deriveGuestManageSigningKey('fedcba9876543210fedcba9876543210');
    const { tokenHash } = generateGuestManageToken();
    const { tokenHash: otherHash } = generateGuestManageToken();
    const now = new Date('2026-12-23T10:00:00.000Z');

    const issued = issueSignedGuestManageToken({
      bookingCode: 'CNM-AAAAAAAA',
      storedHash: tokenHash,
      signingKey,
      now,
    });
    expect(issued.expiresAt).toBe('2026-12-26T10:00:00.000Z');

    const [prefixAndPayload, sig] = issued.rawToken.split('.');
    expect(prefixAndPayload).toBeTruthy();
    expect(sig).toBeTruthy();

    // Tampered signature (flip the first char of the signature, avoiding the final base64url padding bits)
    const tamperedSig = `${sig!.startsWith('A') ? 'B' : 'A'}${sig!.slice(1)}`;
    const tampered = `${prefixAndPayload}.${tamperedSig}`;
    expect(
      verifySignedGuestManageToken({
        rawToken: tampered,
        bookingCode: 'CNM-AAAAAAAA',
        storedHash: tokenHash,
        signingKey,
        now,
      }),
    ).toBe(false);

    // Tampered payload
    const forgedPayload = Buffer.from(
      JSON.stringify({
        b: 'CNM-AAAAAAAA',
        h: tokenHash.slice(0, 16),
        e: Math.floor(now.getTime() / 1000) + 999999,
      }),
      'utf8',
    ).toString('base64url');
    const [, , origSig] = issued.rawToken.split('.');
    expect(
      verifySignedGuestManageToken({
        rawToken: `gst_v1.${forgedPayload}.${origSig}`,
        bookingCode: 'CNM-AAAAAAAA',
        storedHash: tokenHash,
        signingKey,
        now,
      }),
    ).toBe(false);

    // Wrong signing key
    expect(
      verifySignedGuestManageToken({
        rawToken: issued.rawToken,
        bookingCode: 'CNM-AAAAAAAA',
        storedHash: tokenHash,
        signingKey: otherKey,
        now,
      }),
    ).toBe(false);

    // Cross-booking replay
    expect(
      verifySignedGuestManageToken({
        rawToken: issued.rawToken,
        bookingCode: 'CNM-BBBBBBBB',
        storedHash: tokenHash,
        signingKey,
        now,
      }),
    ).toBe(false);

    // Hash fingerprint mismatch / missing hash
    expect(
      verifySignedGuestManageToken({
        rawToken: issued.rawToken,
        bookingCode: 'CNM-AAAAAAAA',
        storedHash: otherHash,
        signingKey,
        now,
      }),
    ).toBe(false);
    expect(
      verifyGuestAccessToken({
        rawToken: issued.rawToken,
        bookingCode: 'CNM-AAAAAAAA',
        storedHash: null,
        signingKey,
        now,
      }),
    ).toBe(false);
  });

  it('issueSignedGuestManageToken enforces minTtlHours floor for near-term showtimes and validates inputs', () => {
    const signingKey = deriveGuestManageSigningKey('0123456789abcdef0123456789abcdef');
    const { tokenHash } = generateGuestManageToken();
    const now = new Date('2026-12-23T10:00:00.000Z');

    const issued = issueSignedGuestManageToken({
      bookingCode: 'CNM-NEAR0001',
      storedHash: tokenHash,
      signingKey,
      showtimeEndsAt: '2026-12-23T10:30:00.000Z',
      now,
      graceHoursAfterShowtime: 1,
      minTtlHours: 24,
    });
    expect(issued.expiresAt).toBe('2026-12-24T10:00:00.000Z');

    expect(() =>
      issueSignedGuestManageToken({
        bookingCode: '   ',
        storedHash: tokenHash,
        signingKey,
      }),
    ).toThrow(/non-empty/);
    expect(() =>
      issueSignedGuestManageToken({
        bookingCode: 'CNM-NEAR0001',
        storedHash: 'bad-hash',
        signingKey,
      }),
    ).toThrow(/SHA-256/);
  });

  it('buildGuestManageUrl encodes booking code and token and rejects unsafe protocols', () => {
    expect(buildGuestManageUrl('https://aura.example.com/', 'cnm-8x4k2p9q', 'gst_v1.abc.def')).toBe(
      'https://aura.example.com/tickets/lookup?code=CNM-8X4K2P9Q&token=gst_v1.abc.def',
    );
    expect(() => buildGuestManageUrl('javascript:alert(1)', 'CNM-8X4K2P9Q', 'gst_abc')).toThrow(
      /http: or https:/,
    );
    expect(() => buildGuestManageUrl('https://aura.example.com', '', 'gst_abc')).toThrow(
      /non-empty/,
    );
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
