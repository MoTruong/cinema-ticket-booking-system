import type { Express } from 'express';
import type { Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDbClient } from '../src/db/client.js';
import { createLogger } from '../src/logger.js';
import { PaymentRepository } from '../src/payments/repository.js';
import { WebhookDispatcher } from '../src/webhooks/dispatcher.js';

const internalApiKey = 'integration-internal-api-key';
const webhookSecret = 'integration-webhook-secret-at-least-32-bytes';
const bookingId = '825c5e20-0f85-46e4-8307-c25ba56818f4';

describe('payment lifecycle with PostgreSQL', () => {
  let database: Knex;
  let app: Express;
  const webhookFetch = vi.fn().mockResolvedValue({ ok: true, status: 204 });

  beforeAll(async () => {
    if (!process.env.PAYMENT_TEST_DATABASE_URL) {
      throw new Error('PAYMENT_TEST_DATABASE_URL is required for payment integration tests');
    }
    database = createDbClient('test', process.env);
    await database.migrate.latest();
    const logger = createLogger({ level: 'silent' });
    app = createApp({
      env: { jsonBodyLimit: '100kb', logLevel: 'silent' },
      logger,
      database,
      paymentFlow: {
        repository: new PaymentRepository(database, internalApiKey),
        dispatcher: new WebhookDispatcher({
          database,
          logger,
          secret: webhookSecret,
          timeoutMs: 1000,
          fetchImpl: webhookFetch,
        }),
        internalApiKey,
        sessionTtlSeconds: 900,
        webhookUrl: 'http://api:3000/api/v1/webhooks/payments',
      },
    });
  });

  beforeEach(async () => {
    webhookFetch.mockClear();
    await database('webhook_deliveries').del();
    await database('payment_transactions').del();
  });

  afterAll(async () => {
    if (database) await database.destroy();
  });

  async function createPayment(idempotencyKey = 'integration-create-001') {
    return request(app)
      .post('/payments/sessions')
      .set('X-API-Key', internalApiKey)
      .set('Idempotency-Key', idempotencyKey)
      .send({ bookingId, bookingCode: 'BK123456', amount: 210000, currency: 'VND' });
  }

  it('persists creation and returns the same response capability for an idempotent retry', async () => {
    const first = await createPayment();
    const retry = await createPayment();
    expect(first.status).toBe(201);
    expect(retry.status).toBe(200);
    expect(retry.body.paymentId).toBe(first.body.paymentId);
    expect(retry.body.checkoutToken).toBe(first.body.checkoutToken);
    expect(await database('payment_transactions').count<{ count: string }[]>('* as count')).toEqual(
      [{ count: '1' }],
    );
  });

  it('rejects reuse of an idempotency key with a different trusted payload', async () => {
    await createPayment();
    const conflict = await request(app)
      .post('/payments/sessions')
      .set('X-API-Key', internalApiKey)
      .set('Idempotency-Key', 'integration-create-001')
      .send({ bookingId, bookingCode: 'BK123456', amount: 220000, currency: 'VND' });
    expect(conflict.status).toBe(409);
  });

  it('allows only one terminal outcome under concurrent checkout and emits one event', async () => {
    const created = await createPayment();
    const checkout = (outcome: 'SUCCESS' | 'FAILED') =>
      request(app)
        .post(`/payments/sessions/${created.body.paymentId}/checkout`)
        .set('Authorization', `Bearer ${created.body.checkoutToken}`)
        .set('X-Request-ID', `race-${outcome.toLowerCase()}`)
        .send({ outcome });
    const responses = await Promise.all([checkout('SUCCESS'), checkout('FAILED')]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const stored = await database('payment_transactions')
      .where({ id: created.body.paymentId })
      .first();
    expect(['succeeded', 'failed']).toContain(stored.status);
    expect(await database('webhook_deliveries').where({ transaction_id: stored.id })).toHaveLength(
      1,
    );
    expect(webhookFetch).toHaveBeenCalledTimes(1);
  });

  it.each(['SUCCESS', 'FAILED', 'CANCELLED'] as const)(
    'persists %s and a stable delivered webhook event',
    async (outcome) => {
      const created = await createPayment(`integration-${outcome.toLowerCase()}`);
      const response = await request(app)
        .post(`/payments/sessions/${created.body.paymentId}/checkout`)
        .set('Authorization', `Bearer ${created.body.checkoutToken}`)
        .set('X-Request-ID', `checkout-${outcome.toLowerCase()}`)
        .send({ outcome });
      expect(response.status).toBe(200);
      expect(response.body.status).toBe(outcome);
      const delivery = await database('webhook_deliveries')
        .where({ transaction_id: created.body.paymentId })
        .first();
      expect(delivery.status).toBe('delivered');
      expect(delivery.attempt_count).toBe(1);
      expect(delivery.event_id).toMatch(/^[0-9a-f-]{36}$/);
    },
  );
});
