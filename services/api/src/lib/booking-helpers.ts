import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { BookingStatus, ShowtimeStatus } from '@ctbs/shared';

export const DEFAULT_CANCEL_MIN_HOURS_BEFORE_SHOWTIME = 2;

const BOOKING_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const BOOKING_CODE_RANDOM_LENGTH = 8;
const GUEST_TOKEN_PREFIX = 'gst_';
const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;

export interface GeneratedGuestManageToken {
  rawToken: string;
  tokenHash: string;
}

export interface EvaluateBookingCancellationInput {
  bookingStatus: BookingStatus;
  showtimeStatus: ShowtimeStatus;
  showtimeStartsAt: Date | string;
  hasCheckedInSeat: boolean;
  now?: Date;
  minHoursBeforeShowtime?: number;
}

export type BookingCancellationDecision =
  | { allowed: true }
  | {
      allowed: false;
      code:
        | 'BOOKING_NOT_CANCELLABLE'
        | 'TICKET_ALREADY_CHECKED_IN'
        | 'SHOWTIME_ALREADY_STARTED'
        | 'CANCELLATION_CUTOFF_PASSED';
      message: string;
    };

/**
 * Generate a public booking reference code matching ^[A-Z0-9-]{4,16}$ (e.g. CNM-8X4K2P9Q).
 */
export function generateBookingCode(
  randomBytesImpl: (size: number) => Buffer = randomBytes,
): string {
  const bytes = randomBytesImpl(BOOKING_CODE_RANDOM_LENGTH);
  let suffix = '';
  for (let i = 0; i < BOOKING_CODE_RANDOM_LENGTH; i += 1) {
    const byte = bytes[i] ?? 0;
    suffix += BOOKING_CODE_ALPHABET[byte % BOOKING_CODE_ALPHABET.length];
  }
  return `CNM-${suffix}`;
}

/**
 * Compute the 64-character lowercase SHA-256 hex digest of a guest manage token.
 */
export function hashGuestManageToken(rawToken: string): string {
  if (typeof rawToken !== 'string' || rawToken.trim().length === 0) {
    throw new Error('Guest manage token must be a non-empty string');
  }
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

/**
 * Generate a high-entropy opaque guest management token and its SHA-256 database hash.
 */
export function generateGuestManageToken(): GeneratedGuestManageToken {
  const rawToken = `${GUEST_TOKEN_PREFIX}${randomBytes(24).toString('hex')}`;
  return {
    rawToken,
    tokenHash: hashGuestManageToken(rawToken),
  };
}

/**
 * Constant-time verification of a guest management token against its stored SHA-256 hex digest.
 */
export function verifyGuestManageToken(rawToken: string, storedHash: string): boolean {
  if (typeof rawToken !== 'string' || rawToken.trim().length === 0) {
    return false;
  }
  if (typeof storedHash !== 'string' || !SHA256_HEX_REGEX.test(storedHash)) {
    return false;
  }

  const computedDigest = createHash('sha256').update(rawToken, 'utf8').digest();
  const storedDigest = Buffer.from(storedHash, 'hex');
  if (computedDigest.length !== storedDigest.length) {
    return false;
  }
  return timingSafeEqual(computedDigest, storedDigest);
}

/**
 * Build an opaque, non-PII QR code string (8..64 chars) for an individual booking seat.
 */
export function buildTicketQrCode(bookingCode: string, seatCode: string): string {
  const normalizedBookingCode = bookingCode.trim().toUpperCase();
  const normalizedSeatCode = seatCode.trim().toUpperCase();
  if (!normalizedBookingCode || !normalizedSeatCode) {
    throw new Error('bookingCode and seatCode must be non-empty');
  }

  const candidate = `QR-${normalizedBookingCode}-${normalizedSeatCode}`.slice(0, 64);
  if (candidate.length < 8) {
    throw new Error('Generated ticket QR code must be at least 8 characters');
  }
  return candidate;
}

/**
 * Mask a customer's full name for public guest ticket lookup (preserving first character per word).
 */
export function maskCustomerName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  if (trimmed.length === 0) {
    return '***';
  }

  return trimmed
    .split(' ')
    .map((word) => {
      const chars = [...word];
      if (chars.length <= 1) {
        return '*';
      }
      return `${chars[0]}${'*'.repeat(chars.length - 1)}`;
    })
    .join(' ');
}

/**
 * Mask an email address for public guest ticket lookup (preserving domain and leading local chars).
 */
export function maskCustomerEmail(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex === trimmed.length - 1) {
    return '***';
  }

  const localPart = trimmed.slice(0, atIndex);
  const domainPart = trimmed.slice(atIndex + 1);
  const localChars = [...localPart];

  if (localChars.length <= 1) {
    return `***@${domainPart}`;
  }
  if (localChars.length === 2) {
    return `${localChars[0]}***@${domainPart}`;
  }
  return `${localChars.slice(0, 2).join('')}***@${domainPart}`;
}

/**
 * Mask a phone number for public guest ticket lookup (preserving prefix and trailing digits).
 */
export function maskCustomerPhone(phone: string): string {
  const trimmed = phone.trim();
  if (trimmed.length <= 4) {
    return '***';
  }
  if (trimmed.length <= 7) {
    return `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
  }
  return `${trimmed.slice(0, 3)}***${trimmed.slice(-4)}`;
}

/**
 * Evaluate whether a booking is eligible for cancellation under policy rules.
 */
export function evaluateBookingCancellationPolicy(
  input: EvaluateBookingCancellationInput,
): BookingCancellationDecision {
  if (input.bookingStatus !== 'pending_payment' && input.bookingStatus !== 'confirmed') {
    return {
      allowed: false,
      code: 'BOOKING_NOT_CANCELLABLE',
      message: `Booking in status "${input.bookingStatus}" cannot be cancelled`,
    };
  }

  if (input.hasCheckedInSeat) {
    return {
      allowed: false,
      code: 'TICKET_ALREADY_CHECKED_IN',
      message: 'Booking cannot be cancelled after a ticket has been checked in',
    };
  }

  const nowMs = (input.now ?? new Date()).getTime();
  const startsAtMs = new Date(input.showtimeStartsAt).getTime();

  if (
    input.showtimeStatus === 'started' ||
    input.showtimeStatus === 'completed' ||
    !Number.isFinite(startsAtMs) ||
    startsAtMs <= nowMs
  ) {
    return {
      allowed: false,
      code: 'SHOWTIME_ALREADY_STARTED',
      message: 'Booking cannot be cancelled after the showtime has started',
    };
  }

  const minHours = input.minHoursBeforeShowtime ?? DEFAULT_CANCEL_MIN_HOURS_BEFORE_SHOWTIME;
  if (input.bookingStatus === 'confirmed' && startsAtMs - nowMs < minHours * 3_600_000) {
    return {
      allowed: false,
      code: 'CANCELLATION_CUTOFF_PASSED',
      message: `Confirmed bookings can only be cancelled at least ${minHours} hours before showtime`,
    };
  }

  return { allowed: true };
}
