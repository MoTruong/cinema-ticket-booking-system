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
  booking_code: 'BK123456',
  idempotency_key: 'create-payment-001',
  amount_vnd: 210000,
  currency: 'VND',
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

function buildApp(overrides: Partial<PaymentRepository> = {}, webhookDelivered = true): Express {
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
      webhookUrl: 'http://api:3000/api/v1/webhooks/payments',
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
    expect(response.body).toMatchObject({
      paymentId: payment.id,
      amount: 210000,
      currency: 'VND',
      status: 'PENDING',
      checkoutToken: 'a'.repeat(43),
    });
  });

  it.each([
    [{ ...validCreate, amount: 0 }],
    [{ ...validCreate, amount: 210000.5 }],
    [{ ...validCreate, currency: 'USD' }],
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
});
