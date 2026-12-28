import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '../src/logger.js';
import {
  computeWebhookPendingGraceMs,
  computeWebhookRetryLeaseMs,
  WebhookDispatcher,
} from '../src/webhooks/dispatcher.js';

function fakeDatabase(
  delivery: Record<string, unknown>,
  rawHandler?: (sql: string, values: unknown[]) => { rows?: unknown[] },
) {
  const updates: Record<string, unknown>[] = [];
  const rawCalls: Array<{ sql: string; values: unknown[] }> = [];
  const database = vi.fn(() => {
    const query = {
      first: vi.fn().mockResolvedValue(delivery),
      update: vi.fn((value) => {
        updates.push(value);
        return Promise.resolve(1);
      }),
      whereNot: vi.fn(() => query),
    };
    return { where: vi.fn(() => query) };
  });
  Object.assign(database, {
    raw: vi.fn((sql: string, values?: unknown[]) => {
      if (values !== undefined) {
        rawCalls.push({ sql, values });
        return Promise.resolve(rawHandler ? rawHandler(sql, values) : { rows: [] });
      }
      return sql;
    }),
  });
  return { database: database as never, updates, rawCalls };
}

describe('WebhookDispatcher', () => {
  const eventId = 'dfc124b7-ced3-4b53-a10d-b38a8b001fd2';
  const payload = { paymentId: 'payment-1', status: 'SUCCESS' };
  const secret = 'webhook-test-secret-that-is-long-enough';

  it('sends exactly the signed raw bytes with timestamp, eventId and requestId', async () => {
    const { database, updates } = fakeDatabase({
      id: 'delivery-1',
      event_id: eventId,
      target_url: 'http://api:3000/api/v1/internal/webhooks/payment',
      payload,
      status: 'pending',
      attempt_count: 0,
    });
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    const dispatcher = new WebhookDispatcher({
      database,
      secret,
      timeoutMs: 1000,
      logger: createLogger({ level: 'silent' }),
      fetchImpl,
      now: () => 1_797_000_000,
    });
    await expect(dispatcher.dispatch('delivery-1', 'request-123')).resolves.toBe(true);
    const [, init] = fetchImpl.mock.calls[0]!;
    const rawBody = init.body as Buffer;
    expect(rawBody.toString('utf8')).toBe(JSON.stringify(payload));
    expect(init.headers['X-Request-ID']).toBe('request-123');
    expect(init.headers['X-Webhook-Event-Id']).toBe(eventId);
    const expected = createHmac('sha256', secret)
      .update(`v1.1797000000.${eventId}.`)
      .update(rawBody)
      .digest('hex');
    expect(init.headers['X-Webhook-Signature']).toBe(expected);
    expect(updates[0]).toMatchObject({ status: 'delivered', attempt_count: 'attempt_count + 1' });
  });

  it('persists failure metadata without throwing or changing the payment', async () => {
    const { database, updates } = fakeDatabase({
      id: 'delivery-1',
      event_id: eventId,
      target_url: 'http://api:3000/api/v1/internal/webhooks/payment',
      payload,
      status: 'pending',
      attempt_count: 0,
    });
    const dispatcher = new WebhookDispatcher({
      database,
      secret,
      timeoutMs: 1000,
      logger: createLogger({ level: 'silent' }),
      fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: 503 }),
    });
    await expect(dispatcher.dispatch('delivery-1', 'request-123')).resolves.toBe(false);
    expect(updates[0]).toMatchObject({
      status: 'failed',
      attempt_count: 'attempt_count + 1',
      last_http_status: 503,
      last_error: 'non_success_response',
    });
  });

  it('aborts a stalled HTTP request at the configured timeout', async () => {
    const { database, updates } = fakeDatabase({
      id: 'delivery-1',
      event_id: eventId,
      target_url: 'http://api:3000/api/v1/internal/webhooks/payment',
      payload,
      status: 'pending',
      attempt_count: 0,
    });
    const fetchImpl = vi.fn((_url: string | URL | Request, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
      });
    });
    const dispatcher = new WebhookDispatcher({
      database,
      secret,
      timeoutMs: 5,
      logger: createLogger({ level: 'silent' }),
      fetchImpl: fetchImpl as typeof fetch,
    });
    await expect(dispatcher.dispatch('delivery-1', 'request-123')).resolves.toBe(false);
    expect(updates[0]).toMatchObject({ status: 'failed', last_error: 'timeout' });
  });

  it('keeps an acknowledged webhook out of the failure path when its outbox update fails', async () => {
    const database = vi.fn(() => ({
      where: vi.fn(() => ({
        first: vi.fn().mockResolvedValue({
          id: 'delivery-1',
          event_id: eventId,
          target_url: 'http://api',
          payload,
          status: 'pending',
          attempt_count: 0,
        }),
        whereNot: vi.fn(() => ({
          update: vi.fn().mockRejectedValue(new Error('database unavailable')),
        })),
      })),
    }));
    Object.assign(database, { raw: vi.fn((value: string) => value) });
    const dispatcher = new WebhookDispatcher({
      database: database as never,
      secret,
      timeoutMs: 1000,
      logger: createLogger({ level: 'silent' }),
      fetchImpl: vi.fn().mockResolvedValue({ ok: true, status: 204, body: { cancel: vi.fn() } }),
    });
    await expect(dispatcher.dispatch('delivery-1', 'request-123')).resolves.toBe(false);
  });

  it('handles a fetch network error and records it without throwing', async () => {
    const { database, updates } = fakeDatabase({
      id: 'delivery-1',
      event_id: eventId,
      target_url: 'http://api',
      payload,
      status: 'pending',
      attempt_count: 0,
    });
    const dispatcher = new WebhookDispatcher({
      database,
      secret,
      timeoutMs: 1000,
      logger: createLogger({ level: 'silent' }),
      fetchImpl: vi.fn().mockRejectedValue(new Error('offline')),
    });
    await expect(dispatcher.dispatch('delivery-1', 'request-123')).resolves.toBe(false);
    expect(updates[0]).toMatchObject({ status: 'failed', last_error: 'network' });
  });

  it('schedules exponential backoff next_retry_at on retryable failures (503, timeout, network, 429, 408)', async () => {
    const fixedNowSec = 1_797_000_000;
    for (const [attemptCount, expectedDelayMs] of [
      [0, 5_000],
      [1, 10_000],
      [2, 20_000],
      [3, 40_000],
    ] as const) {
      const { database, updates } = fakeDatabase({
        id: 'delivery-1',
        event_id: eventId,
        target_url: 'http://api:3000/api/v1/internal/webhooks/payment',
        payload,
        status: 'failed',
        attempt_count: attemptCount,
      });
      const dispatcher = new WebhookDispatcher({
        database,
        secret,
        timeoutMs: 1000,
        logger: createLogger({ level: 'silent' }),
        fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: attemptCount === 0 ? 429 : 503 }),
        now: () => fixedNowSec,
      });
      await expect(dispatcher.dispatch('delivery-1', 'request-backoff')).resolves.toBe(false);
      expect(updates[0]?.next_retry_at).toEqual(new Date(fixedNowSec * 1000 + expectedDelayMs));
    }

    const { database: dbCap, updates: capUpdates } = fakeDatabase({
      id: 'delivery-1',
      event_id: eventId,
      target_url: 'http://api:3000/api/v1/internal/webhooks/payment',
      payload,
      status: 'failed',
      attempt_count: 3,
    });
    const cappedDispatcher = new WebhookDispatcher({
      database: dbCap,
      secret,
      timeoutMs: 1000,
      logger: createLogger({ level: 'silent' }),
      fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: 408 }),
      now: () => fixedNowSec,
      retryMaxDelayMs: 25_000,
    });
    await cappedDispatcher.dispatch('delivery-1', 'request-cap');
    expect(capUpdates[0]?.next_retry_at).toEqual(new Date(fixedNowSec * 1000 + 25_000));
  });

  it('anchors next_retry_at to post-attempt clock so slow timeouts do not shorten backoff', async () => {
    let currentNowSec = 1_797_000_000;
    const { database, updates } = fakeDatabase({
      id: 'delivery-timeout-backoff',
      event_id: eventId,
      target_url: 'http://api:3000/api/v1/internal/webhooks/payment',
      payload,
      status: 'pending',
      attempt_count: 0,
    });
    const fetchImpl = vi.fn(async () => {
      // Simulate PAYMENT_WEBHOOK_TIMEOUT_MS=15000 elapsing before timeout failure.
      currentNowSec += 15;
      throw new DOMException('Timed out', 'TimeoutError');
    });
    const dispatcher = new WebhookDispatcher({
      database,
      secret,
      timeoutMs: 15_000,
      logger: createLogger({ level: 'silent' }),
      fetchImpl: fetchImpl as typeof fetch,
      now: () => currentNowSec,
    });

    await expect(dispatcher.dispatch('delivery-timeout-backoff', 'req-timeout')).resolves.toBe(
      false,
    );
    const [, init] = fetchImpl.mock.calls[0]!;
    expect((init?.headers as Record<string, string>)['X-Webhook-Timestamp']).toBe('1797000000');
    expect(updates[0]).toMatchObject({ status: 'failed', last_error: 'timeout' });
    expect(updates[0]?.next_retry_at).toEqual(new Date((1_797_000_000 + 15) * 1000 + 5_000));
  });

  it('sets next_retry_at to null for non-retryable 4xx responses and when maxAttempts is exhausted', async () => {
    const fixedNowSec = 1_797_000_000;
    for (const status of [400, 401, 404]) {
      const { database, updates } = fakeDatabase({
        id: 'delivery-1',
        event_id: eventId,
        target_url: 'http://api:3000/api/v1/internal/webhooks/payment',
        payload,
        status: 'pending',
        attempt_count: 0,
      });
      const dispatcher = new WebhookDispatcher({
        database,
        secret,
        timeoutMs: 1000,
        logger: createLogger({ level: 'silent' }),
        fetchImpl: vi.fn().mockResolvedValue({ ok: false, status }),
        now: () => fixedNowSec,
      });
      await dispatcher.dispatch('delivery-1', 'request-4xx');
      expect(updates[0]?.next_retry_at).toBeNull();
    }

    const { database: maxDb, updates: maxUpdates } = fakeDatabase({
      id: 'delivery-1',
      event_id: eventId,
      target_url: 'http://api:3000/api/v1/internal/webhooks/payment',
      payload,
      status: 'failed',
      attempt_count: 4,
    });
    const exhaustedDispatcher = new WebhookDispatcher({
      database: maxDb,
      secret,
      timeoutMs: 1000,
      logger: createLogger({ level: 'silent' }),
      fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: 503 }),
      now: () => fixedNowSec,
      maxAttempts: 5,
    });
    await exhaustedDispatcher.dispatch('delivery-1', 'request-max');
    expect(maxUpdates[0]?.next_retry_at).toBeNull();
  });

  it('claims due deliveries with FOR UPDATE SKIP LOCKED and dispatches them', async () => {
    const fixedNow = new Date('2026-12-28T12:00:00.000Z');
    const { database, updates, rawCalls } = fakeDatabase(
      {
        id: 'delivery-due-1',
        event_id: eventId,
        target_url: 'http://api:3000/api/v1/internal/webhooks/payment',
        payload,
        status: 'failed',
        attempt_count: 1,
      },
      () => ({ rows: [{ id: 'delivery-due-1' }] }),
    );
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const dispatcher = new WebhookDispatcher({
      database,
      secret,
      timeoutMs: 3000,
      logger: createLogger({ level: 'silent' }),
      fetchImpl,
      maxAttempts: 5,
    });

    const summary = await dispatcher.retryDueDeliveries({ now: fixedNow, batchSize: 10 });
    expect(summary).toEqual({ claimed: 1, delivered: 1, failed: 0 });
    expect(rawCalls).toHaveLength(1);
    expect(rawCalls[0]?.sql).toContain('FOR UPDATE SKIP LOCKED');
    expect(rawCalls[0]?.sql).toContain("status = 'pending' AND next_retry_at IS NULL");
    expect(rawCalls[0]?.sql).toContain('attempt_count < ?');
    expect(rawCalls[0]?.values).toEqual([
      fixedNow.toISOString(),
      new Date(fixedNow.getTime() - 10_000).toISOString(),
      5,
      10,
      new Date(fixedNow.getTime() + computeWebhookRetryLeaseMs(3000, 10, 5)).toISOString(),
    ]);
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(updates[0]).toMatchObject({ status: 'delivered', next_retry_at: null });
  });

  it('scales default pendingGraceMs and leaseMs from timeoutMs, batchSize, and concurrency', async () => {
    expect(computeWebhookPendingGraceMs(3_000)).toBe(10_000);
    expect(computeWebhookPendingGraceMs(15_000)).toBe(20_000);
    expect(computeWebhookRetryLeaseMs(15_000, 10, 5)).toBe(45_000);
    expect(computeWebhookRetryLeaseMs(15_000, 10, 1)).toBe(165_000);

    const fixedNow = new Date('2026-12-28T12:00:00.000Z');
    const { database, rawCalls } = fakeDatabase({
      id: 'delivery-due-1',
      event_id: eventId,
      target_url: 'http://api:3000/api/v1/internal/webhooks/payment',
      payload,
      status: 'pending',
      attempt_count: 0,
    });
    const dispatcher = new WebhookDispatcher({
      database,
      secret,
      timeoutMs: 15_000,
      logger: createLogger({ level: 'silent' }),
      fetchImpl: vi.fn(),
    });

    const summary = await dispatcher.retryDueDeliveries({ now: fixedNow });
    expect(summary).toEqual({ claimed: 0, delivered: 0, failed: 0 });
    expect(rawCalls[0]?.values).toEqual([
      fixedNow.toISOString(),
      new Date(fixedNow.getTime() - 20_000).toISOString(),
      5,
      10,
      new Date(fixedNow.getTime() + 45_000).toISOString(),
    ]);
  });

  it('dispatches claimed retries with bounded concurrency', async () => {
    const claimedIds = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6'];
    const { database } = fakeDatabase(
      {
        id: 'delivery-batch',
        event_id: eventId,
        target_url: 'http://api:3000/api/v1/internal/webhooks/payment',
        payload,
        status: 'failed',
        attempt_count: 1,
      },
      () => ({ rows: claimedIds.map((id) => ({ id })) }),
    );
    let inFlight = 0;
    let maxInFlight = 0;
    const gates: Array<() => void> = [];
    const fetchImpl = vi.fn(() => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      return new Promise<Response>((resolve) => {
        gates.push(() => {
          inFlight -= 1;
          resolve({ ok: true, status: 204 } as Response);
        });
      });
    });

    const dispatcher = new WebhookDispatcher({
      database,
      secret,
      timeoutMs: 3000,
      logger: createLogger({ level: 'silent' }),
      fetchImpl: fetchImpl as typeof fetch,
    });

    const runPromise = dispatcher.retryDueDeliveries({ concurrency: 2, batchSize: 10 });
    for (let wave = 0; wave < 3; wave += 1) {
      for (let tick = 0; tick < 10 && gates.length < 2; tick += 1) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
      expect(gates).toHaveLength(2);
      expect(inFlight).toBe(2);
      gates.splice(0, 2).forEach((release) => release());
    }

    const summary = await runPromise;
    expect(summary).toEqual({ claimed: 6, delivered: 6, failed: 0 });
    expect(fetchImpl).toHaveBeenCalledTimes(6);
    expect(maxInFlight).toBe(2);
  });
});
