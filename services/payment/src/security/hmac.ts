import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ReplayStore } from './replay-store.js';
import { validateTimestamp } from './timestamp.js';

export const WEBHOOK_SIGNATURE_VERSION = 'v1';
export const WEBHOOK_HEADERS = {
  timestamp: 'X-Webhook-Timestamp',
  eventId: 'X-Webhook-Event-Id',
  signature: 'X-Webhook-Signature',
} as const;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEX_SHA256_REGEX = /^[0-9a-f]{64}$/i;

export interface WebhookSigningInput {
  timestamp: number;
  eventId: string;
  rawBody: Uint8Array;
}

export type WebhookVerificationCode =
  | 'INVALID_TIMESTAMP'
  | 'EXPIRED_TIMESTAMP'
  | 'INVALID_EVENT_ID'
  | 'INVALID_SIGNATURE'
  | 'INVALID_RAW_BODY'
  | 'REPLAY_DETECTED'
  | 'REPLAY_STORE_ERROR';

export type WebhookVerificationResult =
  | { valid: true; timestamp: number; eventId: string }
  | { valid: false; code: WebhookVerificationCode };

function validSecret(secret: string | Uint8Array): boolean {
  return typeof secret === 'string' ? secret.length > 0 : secret.byteLength > 0;
}

function signingPrefix(timestamp: number, eventId: string): Buffer {
  return Buffer.from(`${WEBHOOK_SIGNATURE_VERSION}.${timestamp}.${eventId}.`, 'utf8');
}

function assertSigningInput(input: WebhookSigningInput, secret: string | Uint8Array): void {
  if (!Number.isSafeInteger(input.timestamp) || input.timestamp < 0) {
    throw new TypeError('timestamp must be Unix epoch seconds');
  }
  if (!UUID_REGEX.test(input.eventId)) throw new TypeError('eventId must be a UUID');
  if (!(input.rawBody instanceof Uint8Array)) throw new TypeError('rawBody must be bytes');
  if (!validSecret(secret)) throw new TypeError('HMAC secret must not be empty');
}

/** Sign v1.timestamp.eventId.rawBody with HMAC-SHA256 and return lowercase hex. */
export function signWebhook(input: WebhookSigningInput, secret: string | Uint8Array): string {
  assertSigningInput(input, secret);
  return createHmac('sha256', secret)
    .update(signingPrefix(input.timestamp, input.eventId))
    .update(input.rawBody)
    .digest('hex');
}

export function verifyWebhookSignature(
  input: { timestamp: unknown; eventId: unknown; rawBody: unknown; signature: unknown },
  options: { secret: string | Uint8Array; nowSeconds?: number; maxAgeSeconds?: number },
): WebhookVerificationResult {
  const timestampResult = validateTimestamp(input.timestamp, {
    ...(options.nowSeconds !== undefined ? { nowSeconds: options.nowSeconds } : {}),
    ...(options.maxAgeSeconds !== undefined ? { maxAgeSeconds: options.maxAgeSeconds } : {}),
  });
  if (!timestampResult.valid) return timestampResult;
  if (typeof input.eventId !== 'string' || !UUID_REGEX.test(input.eventId)) {
    return { valid: false, code: 'INVALID_EVENT_ID' };
  }
  if (!(input.rawBody instanceof Uint8Array)) {
    return { valid: false, code: 'INVALID_RAW_BODY' };
  }
  if (typeof input.signature !== 'string' || !HEX_SHA256_REGEX.test(input.signature)) {
    return { valid: false, code: 'INVALID_SIGNATURE' };
  }
  if (!validSecret(options.secret)) return { valid: false, code: 'INVALID_SIGNATURE' };

  const expected = Buffer.from(
    signWebhook(
      {
        timestamp: timestampResult.timestamp,
        eventId: input.eventId,
        rawBody: input.rawBody,
      },
      options.secret,
    ),
    'hex',
  );
  const provided = Buffer.from(input.signature, 'hex');
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return { valid: false, code: 'INVALID_SIGNATURE' };
  }
  return { valid: true, timestamp: timestampResult.timestamp, eventId: input.eventId };
}

/** Verify timestamp/HMAC first, then atomically claim eventId. Storage errors fail closed. */
export async function verifyWebhook(
  input: { timestamp: unknown; eventId: unknown; rawBody: unknown; signature: unknown },
  options: {
    secret: string | Uint8Array;
    replayStore: ReplayStore;
    nowSeconds?: number;
    maxAgeSeconds?: number;
  },
): Promise<WebhookVerificationResult> {
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const result = verifyWebhookSignature(input, { ...options, nowSeconds });
  if (!result.valid) return result;
  const maxAgeSeconds = options.maxAgeSeconds ?? 300;
  const normalizedEventId = result.eventId.toLowerCase();
  try {
    const claimed = await options.replayStore.claim(
      normalizedEventId,
      result.timestamp + maxAgeSeconds,
      nowSeconds,
    );
    return claimed
      ? { valid: true, timestamp: result.timestamp, eventId: normalizedEventId }
      : { valid: false, code: 'REPLAY_DETECTED' };
  } catch {
    return { valid: false, code: 'REPLAY_STORE_ERROR' };
  }
}
