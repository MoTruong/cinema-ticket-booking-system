import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '../src/logger.js';
import { WebhookDispatcher } from '../src/webhooks/dispatcher.js';

function fakeDatabase(delivery: Record<string, unknown>) {
  const updates: Record<string, unknown>[] = [];
  const database = vi.fn(() => ({
    where: vi.fn(() => ({
      first: vi.fn().mockResolvedValue(delivery),
      update: vi.fn((value) => {
        updates.push(value);
        return Promise.resolve(1);
      }),
    })),
  }));
  return { database: database as never, updates };
}

describe('WebhookDispatcher', () => {
  const eventId = 'dfc124b7-ced3-4b53-a10d-b38a8b001fd2';
  const payload = { paymentId: 'payment-1', status: 'SUCCESS' };
  const secret = 'webhook-test-secret-that-is-long-enough';

  it('sends exactly the signed raw bytes with timestamp, eventId and requestId', async () => {
    const { database, updates } = fakeDatabase({
      id: 'delivery-1',
      event_id: eventId,
      target_url: 'http://api:3000/api/v1/webhooks/payments',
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
    expect(updates[0]).toMatchObject({ status: 'delivered', attempt_count: 1 });
  });

  it('persists failure metadata without throwing or changing the payment', async () => {
    const { database, updates } = fakeDatabase({
      id: 'delivery-1',
      event_id: eventId,
      target_url: 'http://api:3000/api/v1/webhooks/payments',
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
      attempt_count: 1,
      last_http_status: 503,
      last_error: 'non_success_response',
    });
  });

  it('aborts a stalled HTTP request at the configured timeout', async () => {
    const { database, updates } = fakeDatabase({
      id: 'delivery-1',
      event_id: eventId,
      target_url: 'http://api:3000/api/v1/webhooks/payments',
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
});
