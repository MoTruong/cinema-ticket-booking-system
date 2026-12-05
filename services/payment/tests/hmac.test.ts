import { createHmac, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { signWebhook, verifyWebhookSignature } from '../src/security/hmac.js';
import { validateTimestamp } from '../src/security/timestamp.js';

const secret = 'a-test-hmac-secret-that-is-long-enough';
const now = 1_800_000_000;
const eventId = randomUUID();
const rawBody = Buffer.from('{"status":"paid","amount":95000}', 'utf8');

function signature(
  overrides: Partial<{ timestamp: number; eventId: string; rawBody: Buffer }> = {},
) {
  return signWebhook({ timestamp: now, eventId, rawBody, ...overrides }, secret);
}

describe('HMAC-SHA256 webhook helpers', () => {
  it('signs and verifies raw bytes', () => {
    expect(
      verifyWebhookSignature(
        { timestamp: now, eventId, rawBody, signature: signature() },
        { secret, nowSeconds: now },
      ),
    ).toEqual({ valid: true, timestamp: now, eventId });
  });

  it('matches an independent HMAC test vector', () => {
    const expected = createHmac('sha256', secret)
      .update(Buffer.from(`v1.${now}.${eventId}.`))
      .update(rawBody)
      .digest('hex');
    expect(signature()).toBe(expected);
  });

  it.each([
    ['modified payload', { rawBody: Buffer.from('{"status":"failed"}') }, secret],
    ['wrong secret', {}, 'another-secret'],
    ['modified timestamp', { timestamp: now - 1 }, secret],
    ['modified event ID', { eventId: randomUUID() }, secret],
    [
      'changed JSON whitespace',
      { rawBody: Buffer.from('{ "status":"paid","amount":95000 }') },
      secret,
    ],
  ])('rejects %s', (_name, changes, verificationSecret) => {
    expect(
      verifyWebhookSignature(
        { timestamp: now, eventId, rawBody, signature: signature(changes) },
        { secret: verificationSecret, nowSeconds: now },
      ),
    ).toEqual({ valid: false, code: 'INVALID_SIGNATURE' });
  });

  it.each(['abcd', 'g'.repeat(64), '', '00'.repeat(33)])(
    'rejects malformed signature %s without throwing',
    (malformed) => {
      expect(
        verifyWebhookSignature(
          { timestamp: now, eventId, rawBody, signature: malformed },
          { secret, nowSeconds: now },
        ),
      ).toEqual({ valid: false, code: 'INVALID_SIGNATURE' });
    },
  );

  it('preserves Unicode raw bytes', () => {
    const unicode = Buffer.from('{"message":"Đã thanh toán 🎟️"}', 'utf8');
    expect(
      verifyWebhookSignature(
        { timestamp: now, eventId, rawBody: unicode, signature: signature({ rawBody: unicode }) },
        { secret, nowSeconds: now },
      ).valid,
    ).toBe(true);
  });

  it.each([
    ['invalid timestamp', '1.5', 'INVALID_TIMESTAMP'],
    ['expired timestamp', now - 301, 'EXPIRED_TIMESTAMP'],
    ['far-future timestamp', now + 301, 'EXPIRED_TIMESTAMP'],
    ['invalid event ID', 'event.with.delimiters', 'INVALID_EVENT_ID'],
    ['invalid body', { parsed: true }, 'INVALID_RAW_BODY'],
  ])('rejects %s', (_name, value, code) => {
    const input = { timestamp: now, eventId, rawBody, signature: signature() };
    if (code.includes('TIMESTAMP')) input.timestamp = value as number;
    else if (code === 'INVALID_EVENT_ID') input.eventId = value as string;
    else input.rawBody = value as unknown as Buffer;
    expect(verifyWebhookSignature(input, { secret, nowSeconds: now })).toEqual({
      valid: false,
      code,
    });
  });
});

describe('timestamp validation', () => {
  it.each([now, now - 300, now + 300, String(now)])(
    'accepts current and inclusive boundary %s',
    (value) => {
      expect(validateTimestamp(value, { nowSeconds: now, maxAgeSeconds: 300 }).valid).toBe(true);
    },
  );

  it.each([NaN, Infinity, -1, 1.5, '01', '1e3', '', now - 301, now + 301])(
    'rejects invalid or out-of-window %s',
    (value) => {
      expect(validateTimestamp(value, { nowSeconds: now, maxAgeSeconds: 300 }).valid).toBe(false);
    },
  );
});
