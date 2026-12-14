import { createHmac, timingSafeEqual } from 'node:crypto';
import { parsePositiveInt, requireEnv, type EnvMap } from '../db/config.js';

export const WEBHOOK_SIGNATURE_VERSION = 'v1';
export const WEBHOOK_HEADERS = {
  timestamp: 'x-webhook-timestamp',
  eventId: 'x-webhook-event-id',
  signature: 'x-webhook-signature',
} as const;
export const DEFAULT_WEBHOOK_MAX_AGE_SECONDS = 300;
export const MAX_WEBHOOK_AGE_SECONDS = 3_600;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEX_SHA256_REGEX = /^[0-9a-f]{64}$/i;
const TIMESTAMP_DIGITS_REGEX = /^\d{1,15}$/;

export interface PaymentWebhookConfig {
  secret: string;
  maxAgeSeconds: number;
}

export interface WebhookSigningInput {
  timestamp: number;
  eventId: string;
  rawBody: Uint8Array;
}

export type WebhookVerificationErrorCode =
  | 'INVALID_TIMESTAMP'
  | 'EXPIRED_TIMESTAMP'
  | 'INVALID_EVENT_ID'
  | 'INVALID_RAW_BODY'
  | 'INVALID_SIGNATURE';

export type WebhookVerificationResult =
  | { valid: true; timestamp: number; eventId: string }
  | { valid: false; code: WebhookVerificationErrorCode };

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      rawBody?: Buffer;
    }
  }
}

/**
 * Load and fail-fast validate payment webhook verification settings.
 */
export function loadPaymentWebhookConfig(env: EnvMap = process.env): PaymentWebhookConfig {
  const secret = requireEnv(env, 'PAYMENT_WEBHOOK_SECRET');
  if (secret.length < 32) {
    throw new Error(
      'Invalid environment variable PAYMENT_WEBHOOK_SECRET: must contain at least 32 non-whitespace characters',
    );
  }

  const maxAgeSeconds = parsePositiveInt(
    env.PAYMENT_WEBHOOK_MAX_AGE_SECONDS,
    DEFAULT_WEBHOOK_MAX_AGE_SECONDS,
    'PAYMENT_WEBHOOK_MAX_AGE_SECONDS',
  );
  if (maxAgeSeconds > MAX_WEBHOOK_AGE_SECONDS) {
    throw new Error(
      `Invalid environment variable PAYMENT_WEBHOOK_MAX_AGE_SECONDS: must not exceed ${MAX_WEBHOOK_AGE_SECONDS} seconds`,
    );
  }

  return {
    secret,
    maxAgeSeconds,
  };
}

function signingPrefix(timestamp: number, eventId: string): Buffer {
  return Buffer.from(`${WEBHOOK_SIGNATURE_VERSION}.${timestamp}.${eventId}.`, 'utf8');
}

/**
 * Sign v1.<timestamp>.<eventId>.<rawBody> with HMAC-SHA256 and return a lowercase hex digest.
 */
export function signPaymentWebhook(
  input: WebhookSigningInput,
  secret: string | Uint8Array,
): string {
  if (!Number.isSafeInteger(input.timestamp) || input.timestamp < 0) {
    throw new TypeError('timestamp must be Unix epoch seconds');
  }
  if (!UUID_REGEX.test(input.eventId)) {
    throw new TypeError('eventId must be a UUID');
  }
  if (!(input.rawBody instanceof Uint8Array)) {
    throw new TypeError('rawBody must be bytes');
  }
  const hasSecret = typeof secret === 'string' ? secret.length > 0 : secret.byteLength > 0;
  if (!hasSecret) {
    throw new TypeError('HMAC secret must not be empty');
  }

  return createHmac('sha256', secret)
    .update(signingPrefix(input.timestamp, input.eventId))
    .update(input.rawBody)
    .digest('hex');
}

/**
 * Verify webhook timestamp freshness (+/- maxAgeSeconds), eventId UUID, rawBody presence,
 * and constant-time HMAC-SHA256 signature matching services/payment.
 */
export function verifyPaymentWebhookSignature(
  input: {
    timestamp: unknown;
    eventId: unknown;
    rawBody: unknown;
    signature: unknown;
  },
  options: {
    secret: string | Uint8Array;
    nowSeconds?: number;
    maxAgeSeconds?: number;
  },
): WebhookVerificationResult {
  if (typeof input.timestamp !== 'string') {
    return { valid: false, code: 'INVALID_TIMESTAMP' };
  }
  const trimmedTimestamp = input.timestamp.trim();
  if (!TIMESTAMP_DIGITS_REGEX.test(trimmedTimestamp)) {
    return { valid: false, code: 'INVALID_TIMESTAMP' };
  }

  const timestamp = Number(trimmedTimestamp);
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    return { valid: false, code: 'INVALID_TIMESTAMP' };
  }

  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const maxAgeSeconds = options.maxAgeSeconds ?? DEFAULT_WEBHOOK_MAX_AGE_SECONDS;
  if (Math.abs(nowSeconds - timestamp) > maxAgeSeconds) {
    return { valid: false, code: 'EXPIRED_TIMESTAMP' };
  }

  if (typeof input.eventId !== 'string' || !UUID_REGEX.test(input.eventId.trim())) {
    return { valid: false, code: 'INVALID_EVENT_ID' };
  }
  const normalizedEventId = input.eventId.trim();

  if (!(input.rawBody instanceof Uint8Array)) {
    return { valid: false, code: 'INVALID_RAW_BODY' };
  }

  if (typeof input.signature !== 'string' || !HEX_SHA256_REGEX.test(input.signature.trim())) {
    return { valid: false, code: 'INVALID_SIGNATURE' };
  }

  const hasSecret =
    typeof options.secret === 'string' ? options.secret.length > 0 : options.secret.byteLength > 0;
  if (!hasSecret) {
    return { valid: false, code: 'INVALID_SIGNATURE' };
  }

  const expectedDigest = Buffer.from(
    signPaymentWebhook(
      {
        timestamp,
        eventId: normalizedEventId,
        rawBody: input.rawBody,
      },
      options.secret,
    ),
    'hex',
  );
  const providedDigest = Buffer.from(input.signature.trim(), 'hex');

  if (
    providedDigest.length !== expectedDigest.length ||
    !timingSafeEqual(providedDigest, expectedDigest)
  ) {
    return { valid: false, code: 'INVALID_SIGNATURE' };
  }

  return {
    valid: true,
    timestamp,
    eventId: normalizedEventId.toLowerCase(),
  };
}
