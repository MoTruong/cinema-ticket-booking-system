import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { signWebhook, verifyWebhook } from '../src/security/hmac.js';
import { InMemoryReplayStore, type ReplayStore } from '../src/security/replay-store.js';

const secret = 'a-test-hmac-secret-that-is-long-enough';
const rawBody = Buffer.from('{"status":"paid"}');

function signedInput(timestamp: number, eventId = randomUUID()) {
  return {
    timestamp,
    eventId,
    rawBody,
    signature: signWebhook({ timestamp, eventId, rawBody }, secret),
  };
}

describe('replay protection', () => {
  it('claims one UUID regardless of the authenticated letter case', async () => {
    const now = 1_800_000_000;
    const replayStore = new InMemoryReplayStore(() => now);
    const options = { secret, replayStore, nowSeconds: now };
    const eventId = 'abcdef00-1234-4abc-8abc-123456789abc';
    expect(await verifyWebhook(signedInput(now, eventId.toUpperCase()), options)).toEqual({
      valid: true,
      timestamp: now,
      eventId,
    });
    expect(await verifyWebhook(signedInput(now, eventId), options)).toEqual({
      valid: false,
      code: 'REPLAY_DETECTED',
    });
  });

  it('uses the verification clock consistently at the inclusive timestamp boundary', async () => {
    const now = 1_800_000_000;
    const storeClockOneSecondLater = new InMemoryReplayStore(() => now + 1);
    const input = signedInput(now - 300);

    expect(
      await verifyWebhook(input, {
        secret,
        replayStore: storeClockOneSecondLater,
        nowSeconds: now,
        maxAgeSeconds: 300,
      }),
    ).toEqual({ valid: true, timestamp: now - 300, eventId: input.eventId.toLowerCase() });
  });

  it('fails closed at capacity and reuses space after expiry', async () => {
    let clock = 1_800_000_000;
    const replayStore = new InMemoryReplayStore(() => clock, 1);
    const first = signedInput(clock);
    const second = signedInput(clock + 1);
    const verify = (input: ReturnType<typeof signedInput>) =>
      verifyWebhook(input, { secret, replayStore, nowSeconds: clock, maxAgeSeconds: 1 });
    expect((await verify(first)).valid).toBe(true);
    clock += 1;
    expect(await verify(second)).toEqual({ valid: false, code: 'REPLAY_STORE_ERROR' });
    expect(await verify(first)).toEqual({ valid: false, code: 'REPLAY_DETECTED' });
    clock += 1;
    expect((await verify(second)).valid).toBe(true);
  });

  it('accepts a new event and rejects a duplicate', async () => {
    const now = 1_800_000_000;
    const store = new InMemoryReplayStore(() => now);
    const input = signedInput(now);
    expect(
      (await verifyWebhook(input, { secret, replayStore: store, nowSeconds: now })).valid,
    ).toBe(true);
    expect(await verifyWebhook(input, { secret, replayStore: store, nowSeconds: now })).toEqual({
      valid: false,
      code: 'REPLAY_DETECTED',
    });
  });

  it('atomically permits only one concurrent claim', async () => {
    const now = 1_800_000_000;
    const store = new InMemoryReplayStore(() => now);
    const results = await Promise.all(
      Array.from({ length: 20 }, () => store.claim('same-event', now + 300)),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('does not claim an event with an invalid signature or timestamp', async () => {
    const now = 1_800_000_000;
    const store = new InMemoryReplayStore(() => now);
    const input = signedInput(now);
    await verifyWebhook(
      { ...input, signature: '0'.repeat(64) },
      { secret, replayStore: store, nowSeconds: now },
    );
    await verifyWebhook(signedInput(now - 301), { secret, replayStore: store, nowSeconds: now });
    expect(store.size).toBe(0);
  });

  it('keeps a boundary event claimed for its entire validity window', async () => {
    let clock = 1_800_000_000;
    const eventTimestamp = clock - 300;
    const store = new InMemoryReplayStore(() => clock);
    expect(await store.claim('boundary-event', eventTimestamp + 300)).toBe(true);
    expect(await store.claim('boundary-event', eventTimestamp + 300)).toBe(false);
    clock += 1;
    expect(await store.claim('boundary-event', clock + 300)).toBe(true);
  });

  it('cleans expired claims when capacity is reached', async () => {
    let clock = 100;
    const store = new InMemoryReplayStore(() => clock, 1);
    await store.claim('old', 101);
    clock = 102;
    await store.claim('new', 200);
    expect(store.size).toBe(1);
  });

  it('fails closed when replay storage throws', async () => {
    const now = 1_800_000_000;
    const failingStore: ReplayStore = {
      claim: async () => Promise.reject(new Error('storage unavailable')),
    };
    expect(
      await verifyWebhook(signedInput(now), {
        secret,
        replayStore: failingStore,
        nowSeconds: now,
      }),
    ).toEqual({ valid: false, code: 'REPLAY_STORE_ERROR' });
  });
});
