import { generateKeyPairSync } from 'node:crypto';
import { jwtVerify } from 'jose';
import { describe, expect, it, vi } from 'vitest';
import type { AppError } from '../src/lib/errors.js';
import {
  createHttpNotificationClient,
  loadNotificationClientConfig,
  signServiceToken,
} from '../src/lib/notification-client.js';
import { createHttpPaymentClient, loadPaymentClientConfig } from '../src/lib/payment-client.js';
import {
  loadPaymentWebhookConfig,
  signPaymentWebhook,
  verifyPaymentWebhookSignature,
} from '../src/lib/payment-webhook.js';

const WEBHOOK_SECRET = '0123456789abcdef0123456789abcdef';
const EVENT_ID = '550e8400-e29b-41d4-a716-446655440000';
const BOOKING_ID = '660e8400-e29b-41d4-a716-446655440001';
const PAYMENT_ID = '770e8400-e29b-41d4-a716-446655440002';

describe('payment-webhook HMAC verification & config', () => {
  it('loadPaymentWebhookConfig validates secret length and maxAgeSeconds bounds', () => {
    expect(() => loadPaymentWebhookConfig({})).toThrow(/PAYMENT_WEBHOOK_SECRET/);
    expect(() => loadPaymentWebhookConfig({ PAYMENT_WEBHOOK_SECRET: 'short' })).toThrow(
      /32 non-whitespace/,
    );
    expect(() =>
      loadPaymentWebhookConfig({
        PAYMENT_WEBHOOK_SECRET: WEBHOOK_SECRET,
        PAYMENT_WEBHOOK_MAX_AGE_SECONDS: '7200',
      }),
    ).toThrow(/3600/);

    expect(
      loadPaymentWebhookConfig({
        PAYMENT_WEBHOOK_SECRET: WEBHOOK_SECRET,
      }),
    ).toEqual({
      secret: WEBHOOK_SECRET,
      maxAgeSeconds: 300,
    });
  });

  it('verifies valid raw-byte HMAC signature within +/- maxAgeSeconds', () => {
    const rawBody = Buffer.from('{"eventType":"payment.succeeded"}', 'utf8');
    const nowSeconds = 1_797_000_000;
    const signature = signPaymentWebhook(
      { timestamp: nowSeconds - 30, eventId: EVENT_ID, rawBody },
      WEBHOOK_SECRET,
    );

    const result = verifyPaymentWebhookSignature(
      {
        timestamp: String(nowSeconds - 30),
        eventId: EVENT_ID,
        rawBody,
        signature,
      },
      { secret: WEBHOOK_SECRET, nowSeconds, maxAgeSeconds: 300 },
    );

    expect(result).toEqual({
      valid: true,
      timestamp: nowSeconds - 30,
      eventId: EVENT_ID,
    });
  });

  it('rejects tampered rawBody bytes, bad signature, expired timestamp, and invalid eventId', () => {
    const rawBody = Buffer.from('{"amountVnd":100000}', 'utf8');
    const nowSeconds = 1_797_000_000;
    const signature = signPaymentWebhook(
      { timestamp: nowSeconds, eventId: EVENT_ID, rawBody },
      WEBHOOK_SECRET,
    );

    expect(
      verifyPaymentWebhookSignature(
        {
          timestamp: String(nowSeconds),
          eventId: EVENT_ID,
          rawBody: Buffer.from('{"amountVnd":999999}', 'utf8'),
          signature,
        },
        { secret: WEBHOOK_SECRET, nowSeconds },
      ),
    ).toEqual({ valid: false, code: 'INVALID_SIGNATURE' });

    expect(
      verifyPaymentWebhookSignature(
        {
          timestamp: String(nowSeconds - 301),
          eventId: EVENT_ID,
          rawBody,
          signature,
        },
        { secret: WEBHOOK_SECRET, nowSeconds, maxAgeSeconds: 300 },
      ),
    ).toEqual({ valid: false, code: 'EXPIRED_TIMESTAMP' });

    expect(
      verifyPaymentWebhookSignature(
        {
          timestamp: 'not-a-timestamp',
          eventId: EVENT_ID,
          rawBody,
          signature,
        },
        { secret: WEBHOOK_SECRET, nowSeconds },
      ),
    ).toEqual({ valid: false, code: 'INVALID_TIMESTAMP' });

    expect(
      verifyPaymentWebhookSignature(
        {
          timestamp: String(nowSeconds),
          eventId: 'bad-uuid',
          rawBody,
          signature,
        },
        { secret: WEBHOOK_SECRET, nowSeconds },
      ),
    ).toEqual({ valid: false, code: 'INVALID_EVENT_ID' });

    expect(
      verifyPaymentWebhookSignature(
        {
          timestamp: String(nowSeconds),
          eventId: EVENT_ID,
          rawBody: undefined,
          signature,
        },
        { secret: WEBHOOK_SECRET, nowSeconds },
      ),
    ).toEqual({ valid: false, code: 'INVALID_RAW_BODY' });
  });
});

describe('payment-client S2S HTTP client', () => {
  it('loadPaymentClientConfig validates URLs and API key strength', () => {
    expect(() =>
      loadPaymentClientConfig({
        PAYMENT_SERVICE_URL: 'ftp://payment.local',
        INTERNAL_API_KEY: 'internal-api-key-1234',
      }),
    ).toThrow(/http or https/);

    expect(() =>
      loadPaymentClientConfig({
        PAYMENT_SERVICE_URL: 'http://payment:3001',
        INTERNAL_API_KEY: 'short',
      }),
    ).toThrow(/INTERNAL_API_KEY/);

    expect(
      loadPaymentClientConfig({
        PAYMENT_SERVICE_URL: 'http://payment:3001/',
        PAYMENT_PUBLIC_URL: 'http://localhost:3001/',
        INTERNAL_API_KEY: 'internal-api-key-1234',
        PAYMENT_HTTP_TIMEOUT_MS: '4000',
      }),
    ).toEqual({
      baseUrl: 'http://payment:3001',
      publicBaseUrl: 'http://localhost:3001',
      internalApiKey: 'internal-api-key-1234',
      timeoutMs: 4000,
    });
  });

  it('createHttpPaymentClient sends X-API-Key, Idempotency-Key, X-Request-ID and builds public paymentUrl', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          paymentId: PAYMENT_ID,
          bookingId: BOOKING_ID,
          bookingCode: 'CNM-8X4K2P9Q',
          amount: 150000,
          currency: 'VND',
          status: 'PENDING',
          expiresAt: '2026-12-20T10:15:00.000Z',
          completedAt: null,
          checkoutToken: 'tok_0123456789abcdef0123456789abcdef',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const client = createHttpPaymentClient(
      {
        baseUrl: 'http://payment:3001',
        publicBaseUrl: 'http://localhost:3001',
        internalApiKey: 'internal-api-key-1234',
        timeoutMs: 3000,
      },
      fetchMock,
    );

    const session = await client.createSession({
      bookingId: BOOKING_ID,
      bookingCode: 'CNM-8X4K2P9Q',
      amountVnd: 150000,
      idempotencyKey: `booking-${BOOKING_ID}`,
      requestId: 'req-trace-001',
    });

    expect(session).toEqual({
      paymentId: PAYMENT_ID,
      status: 'PENDING',
      expiresAt: '2026-12-20T10:15:00.000Z',
      checkoutToken: 'tok_0123456789abcdef0123456789abcdef',
      paymentUrl: `http://localhost:3001/payments/sessions/${PAYMENT_ID}/checkout`,
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://payment:3001/payments/sessions');
    expect(init?.headers).toMatchObject({
      'X-API-Key': 'internal-api-key-1234',
      'Idempotency-Key': `booking-${BOOKING_ID}`,
      'X-Request-ID': 'req-trace-001',
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      bookingId: BOOKING_ID,
      bookingCode: 'CNM-8X4K2P9Q',
      amount: 150000,
      currency: 'VND',
    });
  });

  it('createHttpPaymentClient includes provider when paymentProvider is specified', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          paymentId: PAYMENT_ID,
          bookingId: BOOKING_ID,
          bookingCode: 'CNM-8X4K2P9Q',
          amount: 150000,
          currency: 'VND',
          provider: 'mock_card',
          status: 'PENDING',
          expiresAt: '2026-12-20T10:15:00.000Z',
          completedAt: null,
          checkoutToken: 'tok_0123456789abcdef0123456789abcdef',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const client = createHttpPaymentClient(
      {
        baseUrl: 'http://payment:3001',
        publicBaseUrl: 'http://localhost:3001',
        internalApiKey: 'internal-api-key-1234',
        timeoutMs: 3000,
      },
      fetchMock,
    );

    await client.createSession({
      bookingId: BOOKING_ID,
      bookingCode: 'CNM-8X4K2P9Q',
      amountVnd: 150000,
      idempotencyKey: `booking-${BOOKING_ID}`,
      paymentProvider: 'mock_card',
      expiresAt: '2026-12-20T10:10:00.000Z',
    });

    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(String(init?.body))).toEqual({
      bookingId: BOOKING_ID,
      bookingCode: 'CNM-8X4K2P9Q',
      amount: 150000,
      currency: 'VND',
      provider: 'mock_card',
      expiresAt: '2026-12-20T10:10:00.000Z',
    });
  });

  it('createHttpPaymentClient.refundSession sends X-API-Key, Idempotency-Key, X-Request-ID and maps errors', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          paymentId: PAYMENT_ID,
          status: 'REFUNDED',
          refundedAt: '2026-12-20T10:05:00.000Z',
          webhookDelivered: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const config = {
      baseUrl: 'http://payment:3001',
      publicBaseUrl: 'http://localhost:3001',
      internalApiKey: 'internal-api-key-1234',
      timeoutMs: 3000,
    };
    const client = createHttpPaymentClient(config, fetchMock);
    const result = await client.refundSession!({
      paymentId: PAYMENT_ID,
      idempotencyKey: `refund-booking-${BOOKING_ID}`,
      reason: 'Customer requested cancellation',
      requestId: 'req-refund-1',
    });
    expect(result).toEqual({
      paymentId: PAYMENT_ID,
      status: 'REFUNDED',
      refundedAt: '2026-12-20T10:05:00.000Z',
      webhookDelivered: true,
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`http://payment:3001/payments/sessions/${PAYMENT_ID}/refund`);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      'X-API-Key': 'internal-api-key-1234',
      'Idempotency-Key': `refund-booking-${BOOKING_ID}`,
      'X-Request-ID': 'req-refund-1',
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      reason: 'Customer requested cancellation',
    });

    const timeoutClient = createHttpPaymentClient(
      config,
      vi.fn(async () => {
        throw new DOMException('Timed out', 'TimeoutError');
      }),
    );
    await expect(
      timeoutClient.refundSession!({
        paymentId: PAYMENT_ID,
        idempotencyKey: `refund-booking-${BOOKING_ID}`,
      }),
    ).rejects.toMatchObject<Partial<AppError>>({
      statusCode: 504,
      code: 'PAYMENT_SERVICE_TIMEOUT',
    });

    const rejectedClient = createHttpPaymentClient(
      config,
      vi.fn(async () => new Response('Not refundable', { status: 409 })),
    );
    await expect(
      rejectedClient.refundSession!({
        paymentId: PAYMENT_ID,
        idempotencyKey: `refund-booking-${BOOKING_ID}`,
      }),
    ).rejects.toMatchObject<Partial<AppError>>({
      statusCode: 409,
      code: 'PAYMENT_REFUND_REJECTED',
    });

    const failedClient = createHttpPaymentClient(
      config,
      vi.fn(async () => new Response('Internal error', { status: 500 })),
    );
    await expect(
      failedClient.refundSession!({
        paymentId: PAYMENT_ID,
        idempotencyKey: `refund-booking-${BOOKING_ID}`,
      }),
    ).rejects.toMatchObject<Partial<AppError>>({
      statusCode: 502,
      code: 'PAYMENT_REFUND_FAILED',
    });

    const invalidJsonClient = createHttpPaymentClient(
      config,
      vi.fn(async () => new Response('{"bad":true}', { status: 200 })),
    );
    await expect(
      invalidJsonClient.refundSession!({
        paymentId: PAYMENT_ID,
        idempotencyKey: `refund-booking-${BOOKING_ID}`,
      }),
    ).rejects.toMatchObject<Partial<AppError>>({
      statusCode: 502,
      code: 'PAYMENT_REFUND_FAILED',
    });
  });

  it('createHttpPaymentClient maps timeouts to 504 and non-2xx/invalid responses to 502', async () => {
    const timeoutError = new DOMException('Timed out', 'TimeoutError');
    const timeoutClient = createHttpPaymentClient(
      {
        baseUrl: 'http://payment:3001',
        publicBaseUrl: 'http://payment:3001',
        internalApiKey: 'internal-api-key-1234',
        timeoutMs: 500,
      },
      vi.fn(async () => {
        throw timeoutError;
      }),
    );

    await expect(
      timeoutClient.createSession({
        bookingId: BOOKING_ID,
        bookingCode: 'CNM-8X4K2P9Q',
        amountVnd: 150000,
        idempotencyKey: `booking-${BOOKING_ID}`,
      }),
    ).rejects.toMatchObject<Partial<AppError>>({
      statusCode: 504,
      code: 'PAYMENT_SERVICE_TIMEOUT',
    });

    const badStatusClient = createHttpPaymentClient(
      {
        baseUrl: 'http://payment:3001',
        publicBaseUrl: 'http://payment:3001',
        internalApiKey: 'internal-api-key-1234',
        timeoutMs: 500,
      },
      vi.fn(async () => new Response('Internal error', { status: 500 })),
    );

    await expect(
      badStatusClient.createSession({
        bookingId: BOOKING_ID,
        bookingCode: 'CNM-8X4K2P9Q',
        amountVnd: 150000,
        idempotencyKey: `booking-${BOOKING_ID}`,
      }),
    ).rejects.toMatchObject<Partial<AppError>>({
      statusCode: 502,
      code: 'PAYMENT_SERVICE_UNAVAILABLE',
    });
  });
});

describe('notification-client Ed25519 S2S client', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

  it('loadNotificationClientConfig parses escaped PEM and enforces TTL <= 60s', () => {
    const escapedPem = privatePem.replace(/\n/g, '\\n');
    const config = loadNotificationClientConfig({
      NOTIFICATION_SERVICE_URL: 'http://notification:3002/',
      SERVICE_TOKEN_PRIVATE_KEY: escapedPem,
    });
    expect(config.baseUrl).toBe('http://notification:3002');
    expect(config.tokenTtlSeconds).toBe(60);

    expect(() =>
      loadNotificationClientConfig({
        NOTIFICATION_SERVICE_URL: 'http://notification:3002',
        SERVICE_TOKEN_PRIVATE_KEY: escapedPem,
        SERVICE_TOKEN_TTL_SECONDS: '61',
      }),
    ).toThrow(/60 seconds/);
  });

  it('signServiceToken emits EdDSA JWT verifiable against Ed25519 public key and notification claims', async () => {
    const now = new Date('2026-12-20T10:00:00.000Z');
    const token = await signServiceToken(
      {
        privateKey,
        issuer: 'core-api',
        audience: 'notification',
        tokenTtlSeconds: 60,
      },
      'notification:send',
      now,
    );

    const verified = await jwtVerify(token, publicKey, {
      algorithms: ['EdDSA'],
      issuer: 'core-api',
      audience: 'notification',
      currentDate: now,
    });

    expect(verified.payload.scope).toBe('notification:send');
    expect(Number(verified.payload.exp) - Number(verified.payload.iat)).toBe(60);
  });

  it('createHttpNotificationClient sends Bearer Ed25519 JWT and X-Request-Id', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          notificationId: EVENT_ID,
          status: 'sent',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const client = createHttpNotificationClient(
      {
        baseUrl: 'http://notification:3002',
        sendPath: '/api/v1/notifications/send',
        privateKey,
        issuer: 'core-api',
        audience: 'notification',
        tokenTtlSeconds: 45,
        timeoutMs: 3000,
      },
      fetchMock,
    );

    const result = await client.sendNotification(
      {
        type: 'booking_ticket',
        recipientEmail: 'guest@example.com',
        recipientName: 'Nguyen Van A',
        bookingCode: 'CNM-8X4K2P9Q',
        payload: { movieTitle: 'Galaxy Odyssey' },
      },
      { requestId: 'req-notify-01' },
    );

    expect(result).toEqual({
      notificationId: EVENT_ID,
      status: 'sent',
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://notification:3002/api/v1/notifications/send');
    expect((init?.headers as Record<string, string>)['X-Request-Id']).toBe('req-notify-01');
    const authHeader = (init?.headers as Record<string, string>).Authorization;
    expect(authHeader).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    const verified = await jwtVerify(authHeader!.slice(7), publicKey, {
      algorithms: ['EdDSA'],
      issuer: 'core-api',
      audience: 'notification',
    });
    expect(verified.payload.scope).toBe('notification:send');
  });
});
