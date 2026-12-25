import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { BookingStatus, ShowtimeStatus } from '@ctbs/shared';

export const DEFAULT_CANCEL_MIN_HOURS_BEFORE_SHOWTIME = 2;
export const DEFAULT_CHECK_IN_OPEN_MINUTES_BEFORE_SHOWTIME = 30;
export const DEFAULT_GUEST_MANAGE_GRACE_HOURS_AFTER_SHOWTIME = 24;
export const DEFAULT_GUEST_MANAGE_MIN_TTL_HOURS = 24;

const DEFAULT_GUEST_MANAGE_FALLBACK_TTL_HOURS = 72;
const BOOKING_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const BOOKING_CODE_RANDOM_LENGTH = 8;
const GUEST_TOKEN_PREFIX = 'gst_';
const SIGNED_GUEST_TOKEN_PREFIX = 'gst_v1.';
const TICKET_QR_PREFIX = 'TKT-';
const TICKET_QR_RANDOM_BYTES = 16;
const GUEST_MANAGE_KEY_DOMAIN = 'ctbs:guest-manage-token:v1';
const GUEST_HASH_FINGERPRINT_LENGTH = 16;
const MIN_SIGNING_SECRET_BYTES = 32;
const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;
const BASE64URL_SEGMENT_REGEX = /^[A-Za-z0-9_-]+$/;

export interface GeneratedGuestManageToken {
  rawToken: string;
  tokenHash: string;
}

export interface IssueSignedGuestManageTokenInput {
  bookingCode: string;
  storedHash: string;
  signingKey: Uint8Array;
  showtimeEndsAt?: Date | string;
  now?: Date;
  graceHoursAfterShowtime?: number;
  minTtlHours?: number;
}

export interface IssuedSignedGuestManageToken {
  rawToken: string;
  expiresAt: string;
}

export interface VerifySignedGuestManageTokenInput {
  rawToken: string;
  bookingCode: string;
  storedHash: string;
  signingKey: Uint8Array | undefined;
  now?: Date;
}

export interface VerifyGuestAccessTokenInput {
  rawToken: string;
  bookingCode: string;
  storedHash: string | null | undefined;
  signingKey?: Uint8Array;
  now?: Date;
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

export interface EvaluateTicketCheckInInput {
  bookingStatus: BookingStatus;
  seatStatus: BookingStatus;
  checkedInAt: Date | string | null;
  showtimeStatus: ShowtimeStatus;
  showtimeStartsAt: Date | string;
  showtimeEndsAt: Date | string;
  now?: Date;
  openMinutesBeforeShowtime?: number;
}

export type TicketCheckInDecision =
  | { allowed: true }
  | {
      allowed: false;
      code:
        | 'TICKET_CANCELLED'
        | 'BOOKING_NOT_CONFIRMED'
        | 'TICKET_ALREADY_CHECKED_IN'
        | 'SHOWTIME_CANCELLED'
        | 'SHOWTIME_ALREADY_COMPLETED'
        | 'SHOWTIME_NOT_OPEN_FOR_CHECK_IN'
        | 'CHECK_IN_WINDOW_CLOSED'
        | 'CHECK_IN_WINDOW_NOT_OPEN';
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
 * Derive a domain-separated 32-byte HMAC-SHA256 signing key for emailed guest manage tokens.
 */
export function deriveGuestManageSigningKey(secret: string | Uint8Array): Buffer {
  const secretBytes =
    typeof secret === 'string' ? Buffer.from(secret, 'utf8') : Buffer.from(secret);
  if (secretBytes.length < MIN_SIGNING_SECRET_BYTES) {
    throw new Error(
      `Guest manage signing secret must be at least ${MIN_SIGNING_SECRET_BYTES} bytes`,
    );
  }
  return createHmac('sha256', secretBytes).update(GUEST_MANAGE_KEY_DOMAIN, 'utf8').digest();
}

/**
 * Issue a stateless, expiring HMAC-SHA256 guest management token bound to bookingCode
 * and a fingerprint of the stored checkout token hash (preserving the original DB hash).
 */
export function issueSignedGuestManageToken(
  input: IssueSignedGuestManageTokenInput,
): IssuedSignedGuestManageToken {
  const normalizedBookingCode = input.bookingCode.trim().toUpperCase();
  if (!normalizedBookingCode) {
    throw new Error('bookingCode must be a non-empty string');
  }
  if (!SHA256_HEX_REGEX.test(input.storedHash)) {
    throw new Error('storedHash must be a 64-character lowercase SHA-256 hex digest');
  }
  if (input.signingKey.length < MIN_SIGNING_SECRET_BYTES) {
    throw new Error(`signingKey must be at least ${MIN_SIGNING_SECRET_BYTES} bytes`);
  }

  const nowMs = (input.now ?? new Date()).getTime();
  const minTtlHours = input.minTtlHours ?? DEFAULT_GUEST_MANAGE_MIN_TTL_HOURS;
  const minExpiryMs = nowMs + minTtlHours * 3_600_000;

  let expiresAtMs: number;
  if (input.showtimeEndsAt !== undefined) {
    const endsAtMs = new Date(input.showtimeEndsAt).getTime();
    if (Number.isFinite(endsAtMs)) {
      const graceHours =
        input.graceHoursAfterShowtime ?? DEFAULT_GUEST_MANAGE_GRACE_HOURS_AFTER_SHOWTIME;
      const graceExpiryMs = endsAtMs + graceHours * 3_600_000;
      expiresAtMs = Math.max(minExpiryMs, graceExpiryMs);
    } else {
      expiresAtMs = nowMs + DEFAULT_GUEST_MANAGE_FALLBACK_TTL_HOURS * 3_600_000;
    }
  } else {
    expiresAtMs = nowMs + DEFAULT_GUEST_MANAGE_FALLBACK_TTL_HOURS * 3_600_000;
  }

  const expSeconds = Math.floor(expiresAtMs / 1000);
  const payload = {
    b: normalizedBookingCode,
    h: input.storedHash.slice(0, GUEST_HASH_FINGERPRINT_LENGTH),
    e: expSeconds,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = createHmac('sha256', input.signingKey)
    .update(`${SIGNED_GUEST_TOKEN_PREFIX}${payloadB64}`, 'utf8')
    .digest('base64url');

  return {
    rawToken: `${SIGNED_GUEST_TOKEN_PREFIX}${payloadB64}.${sigB64}`,
    expiresAt: new Date(expSeconds * 1000).toISOString(),
  };
}

/**
 * Verify a signed expiring guest management token (gst_v1.<payload>.<sig>) in constant time.
 */
export function verifySignedGuestManageToken(input: VerifySignedGuestManageTokenInput): boolean {
  if (
    !input.signingKey ||
    input.signingKey.length < MIN_SIGNING_SECRET_BYTES ||
    typeof input.rawToken !== 'string' ||
    typeof input.storedHash !== 'string' ||
    !SHA256_HEX_REGEX.test(input.storedHash) ||
    !input.rawToken.startsWith(SIGNED_GUEST_TOKEN_PREFIX)
  ) {
    return false;
  }

  const normalizedBookingCode = input.bookingCode.trim().toUpperCase();
  if (!normalizedBookingCode) {
    return false;
  }

  const remainder = input.rawToken.slice(SIGNED_GUEST_TOKEN_PREFIX.length);
  const parts = remainder.split('.');
  if (parts.length !== 2) {
    return false;
  }

  const [payloadB64, sigB64] = parts;
  if (
    !payloadB64 ||
    !sigB64 ||
    !BASE64URL_SEGMENT_REGEX.test(payloadB64) ||
    !BASE64URL_SEGMENT_REGEX.test(sigB64)
  ) {
    return false;
  }

  const sigBuf = Buffer.from(sigB64, 'base64url');
  if (sigBuf.length !== 32) {
    return false;
  }

  const expectedSigBuf = createHmac('sha256', input.signingKey)
    .update(`${SIGNED_GUEST_TOKEN_PREFIX}${payloadB64}`, 'utf8')
    .digest();
  if (expectedSigBuf.length !== sigBuf.length || !timingSafeEqual(sigBuf, expectedSigBuf)) {
    return false;
  }

  try {
    const decodedJson = Buffer.from(payloadB64, 'base64url').toString('utf8');
    const parsed: unknown = JSON.parse(decodedJson);
    if (typeof parsed !== 'object' || parsed === null) {
      return false;
    }

    const record = parsed as { b?: unknown; h?: unknown; e?: unknown };
    if (record.b !== normalizedBookingCode) {
      return false;
    }
    if (typeof record.h !== 'string' || record.h.length !== GUEST_HASH_FINGERPRINT_LENGTH) {
      return false;
    }
    const tokenFingerprint = Buffer.from(record.h, 'utf8');
    const storedFingerprint = Buffer.from(
      input.storedHash.slice(0, GUEST_HASH_FINGERPRINT_LENGTH),
      'utf8',
    );
    if (
      tokenFingerprint.length !== storedFingerprint.length ||
      !timingSafeEqual(tokenFingerprint, storedFingerprint)
    ) {
      return false;
    }

    if (typeof record.e !== 'number' || !Number.isSafeInteger(record.e)) {
      return false;
    }
    const nowSeconds = Math.floor((input.now ?? new Date()).getTime() / 1000);
    return nowSeconds < record.e;
  } catch {
    return false;
  }
}

/**
 * Verify either an opaque checkout-session guest token (gst_...) or an expiring signed email token (gst_v1....).
 */
export function verifyGuestAccessToken(input: VerifyGuestAccessTokenInput): boolean {
  if (
    typeof input.rawToken !== 'string' ||
    input.rawToken.trim().length === 0 ||
    typeof input.storedHash !== 'string' ||
    input.storedHash.length === 0
  ) {
    return false;
  }

  if (input.rawToken.startsWith(SIGNED_GUEST_TOKEN_PREFIX)) {
    return verifySignedGuestManageToken({
      rawToken: input.rawToken,
      bookingCode: input.bookingCode,
      storedHash: input.storedHash,
      signingKey: input.signingKey,
      ...(input.now !== undefined ? { now: input.now } : {}),
    });
  }

  return verifyGuestManageToken(input.rawToken, input.storedHash);
}

/**
 * Build a public SPA lookup URL carrying a guest booking code and manage token.
 */
export function buildGuestManageUrl(
  spaBaseUrl: string,
  bookingCode: string,
  guestManageToken: string,
): string {
  const parsedBase = new URL(spaBaseUrl.trim());
  if (parsedBase.protocol !== 'http:' && parsedBase.protocol !== 'https:') {
    throw new Error('spaBaseUrl must use http: or https: protocol');
  }
  const normalizedCode = bookingCode.trim().toUpperCase();
  const trimmedToken = guestManageToken.trim();
  if (!normalizedCode || !trimmedToken) {
    throw new Error('bookingCode and guestManageToken must be non-empty');
  }

  const base = `${parsedBase.origin}${parsedBase.pathname.replace(/\/+$/, '')}`;
  return `${base}/tickets/lookup?code=${encodeURIComponent(normalizedCode)}&token=${encodeURIComponent(trimmedToken)}`;
}

/**
 * Generate a 128-bit CSPRNG opaque, non-PII QR payload per seat (non-derivable from bookingCode/seatCode).
 */
export function generateTicketQrCode(
  randomBytesImpl: (size: number) => Buffer = randomBytes,
): string {
  const bytes = randomBytesImpl(TICKET_QR_RANDOM_BYTES);
  if (!Buffer.isBuffer(bytes) || bytes.length < TICKET_QR_RANDOM_BYTES) {
    throw new Error(`Ticket QR generator requires at least ${TICKET_QR_RANDOM_BYTES} random bytes`);
  }
  return `${TICKET_QR_PREFIX}${bytes.subarray(0, TICKET_QR_RANDOM_BYTES).toString('hex').toUpperCase()}`;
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

/**
 * Evaluate whether a seat ticket is eligible for single-use check-in against booking, seat, and showtime rules.
 */
export function evaluateTicketCheckInPolicy(
  input: EvaluateTicketCheckInInput,
): TicketCheckInDecision {
  if (input.bookingStatus === 'cancelled' || input.seatStatus === 'cancelled') {
    return {
      allowed: false,
      code: 'TICKET_CANCELLED',
      message: 'Ticket has been cancelled and cannot be checked in',
    };
  }

  if (input.bookingStatus === 'pending_payment' || input.seatStatus === 'pending_payment') {
    return {
      allowed: false,
      code: 'BOOKING_NOT_CONFIRMED',
      message: 'Booking payment has not been confirmed',
    };
  }

  if (input.bookingStatus !== 'confirmed' || input.seatStatus !== 'confirmed') {
    return {
      allowed: false,
      code: 'BOOKING_NOT_CONFIRMED',
      message: 'Booking or ticket is not confirmed',
    };
  }

  if (input.checkedInAt !== null) {
    return {
      allowed: false,
      code: 'TICKET_ALREADY_CHECKED_IN',
      message: 'Ticket has already been checked in',
    };
  }

  if (input.showtimeStatus === 'cancelled') {
    return {
      allowed: false,
      code: 'SHOWTIME_CANCELLED',
      message: 'Showtime has been cancelled',
    };
  }

  if (input.showtimeStatus === 'completed') {
    return {
      allowed: false,
      code: 'SHOWTIME_ALREADY_COMPLETED',
      message: 'Showtime has already completed',
    };
  }

  if (input.showtimeStatus === 'draft') {
    return {
      allowed: false,
      code: 'SHOWTIME_NOT_OPEN_FOR_CHECK_IN',
      message: 'Showtime is not open for check-in',
    };
  }

  const nowMs = (input.now ?? new Date()).getTime();
  const startsAtMs = new Date(input.showtimeStartsAt).getTime();
  const endsAtMs = new Date(input.showtimeEndsAt).getTime();
  const openMinutes =
    input.openMinutesBeforeShowtime ?? DEFAULT_CHECK_IN_OPEN_MINUTES_BEFORE_SHOWTIME;
  const openBeforeMs = openMinutes * 60_000;

  if (!Number.isFinite(startsAtMs) || !Number.isFinite(endsAtMs) || nowMs >= endsAtMs) {
    return {
      allowed: false,
      code: 'CHECK_IN_WINDOW_CLOSED',
      message: 'Showtime has already ended; check-in window is closed',
    };
  }

  if (input.showtimeStatus === 'on_sale' && nowMs < startsAtMs - openBeforeMs) {
    return {
      allowed: false,
      code: 'CHECK_IN_WINDOW_NOT_OPEN',
      message: `Check-in opens ${openMinutes} minutes before showtime`,
    };
  }

  return { allowed: true };
}
