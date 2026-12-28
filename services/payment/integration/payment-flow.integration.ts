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
const checkoutSecret = 'integration-checkout-secret-that-is-32-bytes';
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
        repository: new PaymentRepository(database, checkoutSecret),
        dispatcher: new WebhookDispatcher({
          database,
          logger,
          secret: webhookSecret,
          timeoutMs: 1000,
          fetchImpl: webhookFetch,
        }),
        internalApiKey,
        sessionTtlSeconds: 900,
        webhookUrl: 'http://api:3000/api/v1/internal/webhooks/payment',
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

  async function createPayment(
    idempotencyKey = 'integration-create-001',
    extra: { expiresAt?: string } = {},
  ) {
    return request(app)
      .post('/payments/sessions')
      .set('X-API-Key', internalApiKey)
      .set('Idempotency-Key', idempotencyKey)
      .send({
        bookingId,
        bookingCode: 'CNM-8X4K2P9Q',
        amount: 210000,
        currency: 'VND',
        ...extra,
      });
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
      .send({ bookingId, bookingCode: 'CNM-8X4K2P9Q', amount: 220000, currency: 'VND' });
    expect(conflict.status).toBe(409);
  });

  it('returns EXPIRED for the first and every later checkout after expiry', async () => {
    const created = await createPayment();
    await database('payment_transactions')
      .where({ id: created.body.paymentId })
      .update({ expires_at: new Date(Date.now() - 1000) });
    const checkout = () =>
      request(app)
        .post(`/payments/sessions/${created.body.paymentId}/checkout`)
        .set('Authorization', `Bearer ${created.body.checkoutToken}`)
        .send({ outcome: 'SUCCESS' });
    await checkout()
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe('PAYMENT_EXPIRED'));
    await checkout()
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe('PAYMENT_EXPIRED'));
    const fetched = await request(app)
      .get(`/payments/sessions/${created.body.paymentId}`)
      .set('X-API-Key', internalApiKey)
      .expect(200);
    expect(fetched.body.status).toBe('EXPIRED');
  });

  it('returns the existing terminal payment for a same-outcome idempotent checkout', async () => {
    const created = await createPayment();
    const checkout = () =>
      request(app)
        .post(`/payments/sessions/${created.body.paymentId}/checkout`)
        .set('Authorization', `Bearer ${created.body.checkoutToken}`)
        .send({ outcome: 'SUCCESS' });
    await checkout().expect(200);
    await checkout().expect(200);
    expect(
      await database('webhook_deliveries').where({ transaction_id: created.body.paymentId }),
    ).toHaveLength(1);
    expect(webhookFetch).toHaveBeenCalledTimes(1);
  });

  it('maps the succeeded-booking unique index violation to 409', async () => {
    const first = await createPayment('integration-booking-paid-first');
    const second = await createPayment('integration-booking-paid-second');
    await request(app)
      .post(`/payments/sessions/${first.body.paymentId}/checkout`)
      .set('Authorization', `Bearer ${first.body.checkoutToken}`)
      .send({ outcome: 'SUCCESS' })
      .expect(200);
    const conflict = await request(app)
      .post(`/payments/sessions/${second.body.paymentId}/checkout`)
      .set('Authorization', `Bearer ${second.body.checkoutToken}`)
      .send({ outcome: 'SUCCESS' })
      .expect(409);
    expect(conflict.body.error.code).toBe('BOOKING_ALREADY_PAID');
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

  it('expires only overdue pending payment sessions in bulk sweep', async () => {
    const overdue = await createPayment('integration-sweep-overdue');
    const active = await createPayment('integration-sweep-active');
    const succeeded = await createPayment('integration-sweep-succeeded');

    await database('payment_transactions')
      .where({ id: overdue.body.paymentId })
      .update({ expires_at: new Date(Date.now() - 60_000) });
    await database('payment_transactions')
      .where({ id: active.body.paymentId })
      .update({ expires_at: new Date(Date.now() + 600_000) });
    await request(app)
      .post(`/payments/sessions/${succeeded.body.paymentId}/checkout`)
      .set('Authorization', `Bearer ${succeeded.body.checkoutToken}`)
      .send({ outcome: 'SUCCESS' })
      .expect(200);
    await database('payment_transactions')
      .where({ id: succeeded.body.paymentId })
      .update({ expires_at: new Date(Date.now() - 60_000) });

    const repo = new PaymentRepository(database, checkoutSecret);
    const expiredCount = await repo.expireOverduePending();
    expect(expiredCount).toBe(1);

    const rows = await database<{ id: string; status: string; completed_at: Date | null }>(
      'payment_transactions',
    )
      .select('id', 'status', 'completed_at')
      .whereIn('id', [overdue.body.paymentId, active.body.paymentId, succeeded.body.paymentId]);
    const byId = new Map(rows.map((row) => [row.id, row]));

    expect(byId.get(overdue.body.paymentId)?.status).toBe('expired');
    expect(byId.get(overdue.body.paymentId)?.completed_at).not.toBeNull();
    expect(byId.get(active.body.paymentId)?.status).toBe('pending');
    expect(byId.get(succeeded.body.paymentId)?.status).toBe('succeeded');
  });

  it('clamps expiresAt against sessionTtlSeconds, rejects past expiresAt, and preserves default when omitted', async () => {
    const shortTarget = new Date(Date.now() + 180_000).toISOString();
    const shortRes = await createPayment('integration-exp-short', { expiresAt: shortTarget });
    expect(shortRes.status).toBe(201);
    expect(new Date(shortRes.body.expiresAt).getTime()).toBe(new Date(shortTarget).getTime());

    const longTarget = new Date(Date.now() + 3_600_000).toISOString();
    const beforeLong = Date.now();
    const longRes = await createPayment('integration-exp-long', { expiresAt: longTarget });
    expect(longRes.status).toBe(201);
    expect(new Date(longRes.body.expiresAt).getTime()).toBeLessThanOrEqual(
      beforeLong + 900_000 + 5_000,
    );

    const pastRes = await createPayment('integration-exp-past', {
      expiresAt: new Date(Date.now() - 10_000).toISOString(),
    });
    expect(pastRes.status).toBe(400);

    const beforeDefault = Date.now();
    const defaultRes = await createPayment('integration-exp-default');
    expect(defaultRes.status).toBe(201);
    expect(new Date(defaultRes.body.expiresAt).getTime()).toBeGreaterThanOrEqual(
      beforeDefault + 890_000,
    );
  });

  it('refunds a succeeded payment, emits payment.refunded webhook idempotently, and blocks non-succeeded refunds', async () => {
    const pendingRes = await createPayment('integration-refund-pending');
    await request(app)
      .post(`/payments/sessions/${pendingRes.body.paymentId}/refund`)
      .set('X-API-Key', internalApiKey)
      .set('Idempotency-Key', 'refund-pending-key')
      .send({})
      .expect(409);

    const created = await createPayment('integration-refund-ok');
    await request(app)
      .post(`/payments/sessions/${created.body.paymentId}/checkout`)
      .set('Authorization', `Bearer ${created.body.checkoutToken}`)
      .send({ outcome: 'SUCCESS' })
      .expect(200);

    webhookFetch.mockClear();

    const refundRes = await request(app)
      .post(`/payments/sessions/${created.body.paymentId}/refund`)
      .set('X-API-Key', internalApiKey)
      .set('Idempotency-Key', 'refund-ok-key-001')
      .set('X-Request-ID', 'refund-int-trace')
      .send({ reason: 'Customer requested cancellation' })
      .expect(200);

    expect(refundRes.body).toMatchObject({
      paymentId: created.body.paymentId,
      status: 'REFUNDED',
      webhookDelivered: true,
    });
    expect(refundRes.body.refundedAt).toBeTypeOf('string');
    expect(webhookFetch).toHaveBeenCalledTimes(1);

    const deliveries = await database('webhook_deliveries').where({
      transaction_id: created.body.paymentId,
      event_type: 'payment.refunded',
    });
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0].status).toBe('delivered');

    const retryRes = await request(app)
      .post(`/payments/sessions/${created.body.paymentId}/refund`)
      .set('X-API-Key', internalApiKey)
      .set('Idempotency-Key', 'refund-ok-key-001')
      .send({ reason: 'Customer requested cancellation' })
      .expect(200);
    expect(retryRes.body.status).toBe('REFUNDED');
    expect(webhookFetch).toHaveBeenCalledTimes(1);

    await request(app)
      .post(`/payments/sessions/${created.body.paymentId}/refund`)
      .set('X-API-Key', internalApiKey)
      .set('Idempotency-Key', 'refund-ok-key-001')
      .send({ reason: 'Different reason' })
      .expect(409);

    await request(app)
      .post(`/payments/sessions/${created.body.paymentId}/refund`)
      .set('X-API-Key', internalApiKey)
      .set('Idempotency-Key', 'refund-ok-key-002')
      .send({})
      .expect(409);
  });

  it('schedules backoff on webhook failure, retries due deliveries with the same event_id, and re-dispatches on idempotent checkout', async () => {
    const first = await createPayment('integration-retry-sweeper');
    webhookFetch.mockResolvedValueOnce({ ok: false, status: 503 });

    const checkoutRes = await request(app)
      .post(`/payments/sessions/${first.body.paymentId}/checkout`)
      .set('Authorization', `Bearer ${first.body.checkoutToken}`)
      .send({ outcome: 'SUCCESS' })
      .expect(200);
    expect(checkoutRes.body.webhookDelivered).toBe(false);

    const failedDelivery = await database('webhook_deliveries')
      .where({ transaction_id: first.body.paymentId })
      .first();
    expect(failedDelivery.status).toBe('failed');
    expect(failedDelivery.attempt_count).toBe(1);
    expect(failedDelivery.next_retry_at).not.toBeNull();

    const logger = createLogger({ level: 'silent' });
    const dispatcher = new WebhookDispatcher({
      database,
      logger,
      secret: webhookSecret,
      timeoutMs: 1000,
      fetchImpl: webhookFetch,
    });
    const summary = await dispatcher.retryDueDeliveries({
      now: new Date(new Date(failedDelivery.next_retry_at).getTime() + 1000),
    });
    expect(summary).toEqual({ claimed: 1, delivered: 1, failed: 0 });

    const retriedDelivery = await database('webhook_deliveries')
      .where({ id: failedDelivery.id })
      .first();
    expect(retriedDelivery.event_id).toBe(failedDelivery.event_id);
    expect(retriedDelivery.status).toBe('delivered');
    expect(retriedDelivery.attempt_count).toBe(2);
    expect(retriedDelivery.next_retry_at).toBeNull();

    const second = await createPayment('integration-retry-checkout-idempotent');
    webhookFetch.mockResolvedValueOnce({ ok: false, status: 503 });
    const initialFail = await request(app)
      .post(`/payments/sessions/${second.body.paymentId}/checkout`)
      .set('Authorization', `Bearer ${second.body.checkoutToken}`)
      .send({ outcome: 'FAILED' })
      .expect(200);
    expect(initialFail.body.webhookDelivered).toBe(false);

    const retryCheckout = await request(app)
      .post(`/payments/sessions/${second.body.paymentId}/checkout`)
      .set('Authorization', `Bearer ${second.body.checkoutToken}`)
      .send({ outcome: 'FAILED' })
      .expect(200);
    expect(retryCheckout.body.webhookDelivered).toBe(true);
    expect(
      await database('webhook_deliveries').where({ transaction_id: second.body.paymentId }),
    ).toHaveLength(1);
  });
});
