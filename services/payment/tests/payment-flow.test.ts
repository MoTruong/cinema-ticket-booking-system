import type { Express } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/logger.js';
import type { PaymentRepository } from '../src/payments/repository.js';
import type { PaymentRow } from '../src/payments/types.js';
import type { WebhookDispatcher } from '../src/webhooks/dispatcher.js';

const apiKey = 'unit-test-internal-api-key';
const payment: PaymentRow = {
  id: '9b78b9f1-6b64-46f6-8d73-8e8dc93e5c91',
  booking_id: '825c5e20-0f85-46e4-8307-c25ba56818f4',
  booking_code: 'CNM-8X4K2P9Q',
  idempotency_key: 'create-payment-001',
  amount_vnd: 210000,
  currency: 'VND',
  provider: 'mock_gateway',
  status: 'pending',
  failure_reason: null,
  checkout_token_hash: 'hash',
  request_fingerprint: 'fingerprint',
  request_id: 'request-1',
  expires_at: new Date('2026-12-10T08:15:00.000Z'),
  paid_at: null,
  completed_at: null,
  created_at: new Date('2026-12-10T08:00:00.000Z'),
  updated_at: new Date('2026-12-10T08:00:00.000Z'),
};

function buildApp(
  overrides: Partial<PaymentRepository> = {},
  webhookDelivered = true,
  checkoutRateLimit = 20,
): Express {
  const repository = {
    create: vi.fn().mockResolvedValue({
      kind: 'created',
      payment,
      checkoutToken: 'a'.repeat(43),
    }),
    getById: vi.fn().mockResolvedValue(payment),
    checkout: vi.fn().mockResolvedValue({
      kind: 'updated',
      payment: { ...payment, status: 'succeeded', completed_at: new Date() },
      deliveryId: 'delivery-1',
    }),
    ...overrides,
  } as unknown as PaymentRepository;
  const dispatcher = {
    dispatch: vi.fn().mockResolvedValue(webhookDelivered),
  } as unknown as WebhookDispatcher;
  return createApp({
    env: { jsonBodyLimit: '100kb', logLevel: 'silent' },
    logger: createLogger({ level: 'silent' }),
    database: { raw: async () => undefined },
    paymentFlow: {
      repository,
      dispatcher,
      internalApiKey: apiKey,
      sessionTtlSeconds: 900,
      webhookUrl: 'http://api:3000/api/v1/internal/webhooks/payment',
      checkoutRateLimit,
    },
  });
}

const validCreate = {
  bookingId: payment.booking_id,
  bookingCode: payment.booking_code,
  amount: payment.amount_vnd,
  currency: 'VND',
};

describe('payment HTTP lifecycle', () => {
  it('rejects session creation without the S2S API key', async () => {
    const response = await request(buildApp())
      .post('/payments/sessions')
      .set('Idempotency-Key', 'create-payment-001')
      .send(validCreate);
    expect(response.status).toBe(401);
  });

  it('creates a pending session and returns a scoped checkout capability', async () => {
    const response = await request(buildApp())
      .post('/payments/sessions')
      .set('X-API-Key', apiKey)
      .set('Idempotency-Key', 'create-payment-001')
      .send(validCreate);
    expect(response.status).toBe(201);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toMatchObject({
      paymentId: payment.id,
      amount: 210000,
      currency: 'VND',
      status: 'PENDING',
      checkoutToken: 'a'.repeat(43),
    });
  });

  it('gets a payment session and rejects malformed, unauthorized, and missing session requests', async () => {
    const app = buildApp();
    await request(app).get(`/payments/sessions/${payment.id}`).set('X-API-Key', apiKey).expect(200);
    await request(app).get('/payments/sessions/not-a-uuid').set('X-API-Key', apiKey).expect(400);
    await request(app).get(`/payments/sessions/${payment.id}`).expect(401);
    await request(buildApp({ getById: vi.fn().mockResolvedValue(undefined) }))
      .get(`/payments/sessions/${payment.id}`)
      .set('X-API-Key', apiKey)
      .expect(404);
  });

  it('returns 400 when Idempotency-Key is missing or malformed', async () => {
    await request(buildApp())
      .post('/payments/sessions')
      .set('X-API-Key', apiKey)
      .send(validCreate)
      .expect(400);
    await request(buildApp())
      .post('/payments/sessions')
      .set('X-API-Key', apiKey)
      .set('Idempotency-Key', 'bad')
      .send(validCreate)
      .expect(400);
  });

  it('returns the same expired response on repeated checkout attempts', async () => {
    const app = buildApp({
      checkout: vi.fn().mockResolvedValue({
        kind: 'expired',
        payment: { ...payment, status: 'expired', completed_at: new Date() },
      }),
    });
    const checkout = () =>
      request(app)
        .post(`/payments/sessions/${payment.id}/checkout`)
        .set('Authorization', `Bearer ${'a'.repeat(43)}`)
        .send({ outcome: 'SUCCESS' });
    await checkout()
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe('PAYMENT_EXPIRED'));
    await checkout()
      .expect(409)
      .expect(({ body }) => expect(body.error.code).toBe('PAYMENT_EXPIRED'));
  });

  it('does not dispatch a webhook again for an idempotent same-outcome checkout', async () => {
    const repository = {
      checkout: vi
        .fn()
        .mockResolvedValue({ kind: 'existing', payment: { ...payment, status: 'succeeded' } }),
    };
    const app = buildApp(repository);
    await request(app)
      .post(`/payments/sessions/${payment.id}/checkout`)
      .set('Authorization', `Bearer ${'a'.repeat(43)}`)
      .send({ outcome: 'SUCCESS' })
      .expect(200);
    const dispatcher = (app as unknown as { locals: { paymentDispatcher: WebhookDispatcher } })
      .locals.paymentDispatcher;
    expect(repository.checkout).toHaveBeenCalledOnce();
    expect(dispatcher.dispatch).not.toHaveBeenCalled();
  });

  it('hides a wrong checkout token behind 404', async () => {
    const app = buildApp({ checkout: vi.fn().mockResolvedValue({ kind: 'not_found' }) });
    const response = await request(app)
      .post(`/payments/sessions/${payment.id}/checkout`)
      .set('Authorization', `Bearer ${'b'.repeat(43)}`)
      .send({ outcome: 'SUCCESS' });
    expect(response.status).toBe(404);
  });

  it('allows configured browser origins to preflight checkout', async () => {
    const response = await request(buildApp())
      .options(`/payments/sessions/${payment.id}/checkout`)
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type');
    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('rate limits browser checkout attempts', async () => {
    const app = buildApp({}, true, 1);
    const checkout = () =>
      request(app)
        .post(`/payments/sessions/${payment.id}/checkout`)
        .set('Authorization', `Bearer ${'a'.repeat(43)}`)
        .send({ outcome: 'SUCCESS' });
    await checkout().expect(200);
    const limited = await checkout().expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });

  it.each([
    [{ ...validCreate, amount: 0 }],
    [{ ...validCreate, amount: 210000.5 }],
    [{ ...validCreate, currency: 'USD' }],
    [{ ...validCreate, bookingCode: 'CNM_bad-code' }],
    [{ ...validCreate, status: 'SUCCESS' }],
  ])('rejects invalid or client-controlled payment data', async (body) => {
    const response = await request(buildApp())
      .post('/payments/sessions')
      .set('X-API-Key', apiKey)
      .set('Idempotency-Key', 'create-payment-001')
      .send(body);
    expect(response.status).toBe(400);
  });

  it('hides checkout sessions when the capability is missing', async () => {
    const response = await request(buildApp())
      .post(`/payments/sessions/${payment.id}/checkout`)
      .send({ outcome: 'SUCCESS' });
    expect(response.status).toBe(404);
  });

  it.each(['SUCCESS', 'FAILED', 'CANCELLED'])('accepts simulated %s checkout', async (outcome) => {
    const response = await request(buildApp())
      .post(`/payments/sessions/${payment.id}/checkout`)
      .set('Authorization', `Bearer ${'a'.repeat(43)}`)
      .set('X-Request-ID', 'core-checkout-1')
      .send({ outcome });
    expect(response.status).toBe(200);
    expect(response.body.webhookDelivered).toBe(true);
  });

  it('rejects a different terminal outcome with 409', async () => {
    const app = buildApp({
      checkout: vi.fn().mockResolvedValue({
        kind: 'conflict',
        payment: { ...payment, status: 'succeeded' },
      }),
    });
    const response = await request(app)
      .post(`/payments/sessions/${payment.id}/checkout`)
      .set('Authorization', `Bearer ${'a'.repeat(43)}`)
      .send({ outcome: 'FAILED' });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('INVALID_PAYMENT_STATE');
  });

  it('keeps the terminal response successful when webhook delivery fails', async () => {
    const repository = {
      checkout: vi.fn().mockResolvedValue({
        kind: 'updated',
        payment: { ...payment, status: 'failed', completed_at: new Date() },
        deliveryId: 'delivery-1',
      }),
    } as unknown as Partial<PaymentRepository>;
    const app = buildApp(repository, false);
    const response = await request(app)
      .post(`/payments/sessions/${payment.id}/checkout`)
      .set('Authorization', `Bearer ${'a'.repeat(43)}`)
      .send({ outcome: 'FAILED' });
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('FAILED');
    expect(response.body.webhookDelivered).toBe(false);
  });

  it('forwards provider to repository.create and returns it in the DTO', async () => {
    const createMock = vi.fn().mockResolvedValue({
      kind: 'created',
      payment: { ...payment, provider: 'mock_card' },
      checkoutToken: 'a'.repeat(43),
    });
    const response = await request(buildApp({ create: createMock }))
      .post('/payments/sessions')
      .set('X-API-Key', apiKey)
      .set('Idempotency-Key', 'create-payment-provider-001')
      .send({ ...validCreate, provider: 'mock_card' });
    expect(response.status).toBe(201);
    expect(createMock).toHaveBeenCalledWith(
      { ...validCreate, provider: 'mock_card' },
      'create-payment-provider-001',
      expect.any(String),
      900,
    );
    expect(response.body.provider).toBe('mock_card');
  });

  it('rejects an unknown payment provider with 400', async () => {
    const response = await request(buildApp())
      .post('/payments/sessions')
      .set('X-API-Key', apiKey)
      .set('Idempotency-Key', 'create-payment-bad-provider')
      .send({ ...validCreate, provider: 'unknown_provider' });
    expect(response.status).toBe(400);
  });

  it('forwards valid future ISO expiresAt (Z or +07:00) to repository.create', async () => {
    const futureUtc = new Date(Date.now() + 5 * 60_000).toISOString();
    const futureVn = new Date(Date.now() + 6 * 60_000).toISOString().replace('Z', '+00:00');
    const createMock = vi.fn().mockResolvedValue({
      kind: 'created',
      payment: { ...payment, expires_at: new Date(futureUtc) },
      checkoutToken: 'a'.repeat(43),
    });
    const app = buildApp({ create: createMock });

    const res1 = await request(app)
      .post('/payments/sessions')
      .set('X-API-Key', apiKey)
      .set('Idempotency-Key', 'create-payment-exp-utc')
      .send({ ...validCreate, expiresAt: futureUtc });
    expect(res1.status).toBe(201);
    expect(createMock).toHaveBeenCalledWith(
      { ...validCreate, expiresAt: futureUtc },
      'create-payment-exp-utc',
      expect.any(String),
      900,
    );

    const res2 = await request(app)
      .post('/payments/sessions')
      .set('X-API-Key', apiKey)
      .set('Idempotency-Key', 'create-payment-exp-offset')
      .send({ ...validCreate, expiresAt: futureVn });
    expect(res2.status).toBe(201);
  });

  it.each([
    ['past timestamp', new Date(Date.now() - 60_000).toISOString()],
    ['current timestamp', new Date(Date.now() - 1).toISOString()],
    ['timezone-less ISO string', '2027-12-30T10:00:00'],
    ['non-datetime string', 'tomorrow'],
  ])('rejects invalid expiresAt (%s) with 400', async (_label, expiresAt) => {
    const response = await request(buildApp())
      .post('/payments/sessions')
      .set('X-API-Key', apiKey)
      .set('Idempotency-Key', 'create-payment-bad-expires')
      .send({ ...validCreate, expiresAt });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('maps repository invalid_expires_at result to 400 VALIDATION_ERROR', async () => {
    const futureUtc = new Date(Date.now() + 60_000).toISOString();
    const app = buildApp({
      create: vi.fn().mockResolvedValue({ kind: 'invalid_expires_at' }),
    });
    const response = await request(app)
      .post('/payments/sessions')
      .set('X-API-Key', apiKey)
      .set('Idempotency-Key', 'create-payment-repo-bad-exp')
      .send({ ...validCreate, expiresAt: futureUtc });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});
