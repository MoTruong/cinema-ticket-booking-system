import { generateKeyPairSync, randomUUID } from 'node:crypto';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Writable } from 'node:stream';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp as createApiApp } from '../services/api/src/app.js';
import { createLogger as createApiLogger } from '../services/api/src/lib/logger.js';
import { createHttpNotificationClient } from '../services/api/src/lib/notification-client.js';
import { createHttpPaymentClient } from '../services/api/src/lib/payment-client.js';
import {
  createHttpLogger as createNotificationHttpLogger,
  createLogger as createNotificationLogger,
} from '../services/notification/src/logger.js';
import { createApp as createPaymentApp } from '../services/payment/src/app.js';
import { createLogger as createPaymentLogger } from '../services/payment/src/logger.js';
import type { PaymentRepository } from '../services/payment/src/payments/repository.js';
import { WebhookDispatcher } from '../services/payment/src/webhooks/dispatcher.js';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createMemoryLogStream() {
  const entries: Array<Record<string, unknown>> = [];
  let buffer = '';
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      buffer += chunk.toString('utf8');
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) {
          entries.push(JSON.parse(trimmed) as Record<string, unknown>);
        }
      }
      callback();
    },
  });
  return { entries, stream };
}

async function waitForLogEntries(
  entries: Array<Record<string, unknown>>,
  requestId: string,
): Promise<boolean> {
  for (let i = 0; i < 20; i++) {
    if (entries.some((e) => e.requestId === requestId)) return true;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return false;
}

describe('Cross-service x-request-id propagation', () => {
  const apiLogs = createMemoryLogStream();
  const paymentLogs = createMemoryLogStream();
  const notificationLogs = createMemoryLogStream();

  const internalApiKey = 'trace-test-internal-api-key-1234';
  const { privateKey } = generateKeyPairSync('ed25519');

  let paymentServer: http.Server;
  let notificationServer: http.Server;
  let paymentBaseUrl: string;
  let notificationBaseUrl: string;
  let apiApp: ReturnType<typeof createApiApp>;

  beforeAll(async () => {
    const paymentLogger = createPaymentLogger({ level: 'info', destination: paymentLogs.stream });
    const mockPaymentRepo = {
      create: vi.fn(async (input: { bookingId: string; bookingCode: string; amount: number }) => ({
        kind: 'created' as const,
        checkoutToken: 'c'.repeat(43),
        payment: {
          id: randomUUID(),
          booking_id: input.bookingId,
          booking_code: input.bookingCode,
          idempotency_key: 'idem-trace-1',
          amount_vnd: input.amount,
          currency: 'VND',
          status: 'pending' as const,
          failure_reason: null,
          checkout_token_hash: 'hash',
          request_fingerprint: 'fp',
          request_id: null,
          expires_at: new Date(Date.now() + 60_000),
          paid_at: null,
          completed_at: null,
          created_at: new Date(),
          updated_at: new Date(),
        },
      })),
    } as unknown as PaymentRepository;

    const paymentApp = createPaymentApp({
      env: { jsonBodyLimit: '100kb', logLevel: 'info' },
      logger: paymentLogger,
      database: { raw: async () => undefined },
      paymentFlow: {
        repository: mockPaymentRepo,
        dispatcher: {} as WebhookDispatcher,
        internalApiKey,
        sessionTtlSeconds: 900,
        webhookUrl: 'http://127.0.0.1:3000/api/v1/internal/webhooks/payment',
      },
    });

    paymentServer = await new Promise<http.Server>((resolve) => {
      const server = paymentApp.listen(0, '127.0.0.1', () => resolve(server));
    });
    const paymentAddr = paymentServer.address() as AddressInfo;
    paymentBaseUrl = `http://127.0.0.1:${paymentAddr.port}`;

    const notificationLogger = createNotificationLogger('info', notificationLogs.stream);
    const notificationApp = express();
    notificationApp.use(createNotificationHttpLogger(notificationLogger));
    notificationApp.post('/api/v1/notifications/send', (_req, res) => {
      res.status(202).json({ notificationId: randomUUID(), status: 'sent' });
    });

    notificationServer = await new Promise<http.Server>((resolve) => {
      const server = notificationApp.listen(0, '127.0.0.1', () => resolve(server));
    });
    const notificationAddr = notificationServer.address() as AddressInfo;
    notificationBaseUrl = `http://127.0.0.1:${notificationAddr.port}`;

    const apiLogger = createApiLogger({ level: 'info', destination: apiLogs.stream });
    const paymentClient = createHttpPaymentClient({
      baseUrl: paymentBaseUrl,
      publicBaseUrl: paymentBaseUrl,
      internalApiKey,
      timeoutMs: 3_000,
    });
    const notificationClient = createHttpNotificationClient({
      baseUrl: notificationBaseUrl,
      sendPath: '/api/v1/notifications/send',
      privateKey,
      issuer: 'core-api',
      audience: 'notification',
      tokenTtlSeconds: 60,
      timeoutMs: 3_000,
    });

    apiApp = createApiApp({
      env: {
        nodeEnv: 'test',
        port: 0,
        logLevel: 'info',
        corsOrigins: ['http://localhost:5173'],
        jsonBodyLimit: '100kb',
        rateLimitWindowMs: 60_000,
        rateLimitMax: 1000,
        trustProxy: false,
      },
      logger: apiLogger,
      database: { raw: async () => undefined },
      registerRoutes(app) {
        app.post('/internal-trace-test', async (req, res, next) => {
          try {
            const requestId = typeof req.id === 'string' ? req.id : undefined;
            const session = await paymentClient.createSession({
              bookingId: randomUUID(),
              bookingCode: 'CNM-TRC01',
              amountVnd: 150000,
              idempotencyKey: `trace-${randomUUID()}`,
              ...(requestId !== undefined ? { requestId } : {}),
            });
            const notify = await notificationClient.sendNotification(
              {
                type: 'booking_ticket',
                recipientEmail: 'customer@aura.test',
                recipientName: 'Nguyen Van Test',
                bookingCode: 'CNM-TRC01',
                payload: {
                  movieTitle: 'AURA Test',
                  cinemaName: 'AURA Làng Đại Học',
                  screenName: 'Phòng 01',
                  startsAt: '2026-12-21T19:30:00+07:00',
                  seats: ['A1'],
                  totalAmountVnd: 150000,
                },
              },
              ...(requestId !== undefined ? [{ requestId }] : []),
            );
            res.json({ requestId, paymentId: session.paymentId, notifyStatus: notify?.status });
          } catch (error) {
            next(error);
          }
        });
      },
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => paymentServer.close(() => resolve()));
    await new Promise<void>((resolve) => notificationServer.close(() => resolve()));
  });

  it('1. preserves a valid incoming x-request-id across API, Payment, and Notification Pino logs', async () => {
    const traceId = 'trace-valid-e2e-001';
    const res = await request(apiApp)
      .post('/internal-trace-test')
      .set('X-Request-Id', traceId)
      .send({});

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe(traceId);
    expect(res.body.requestId).toBe(traceId);

    expect(await waitForLogEntries(apiLogs.entries, traceId)).toBe(true);
    expect(await waitForLogEntries(paymentLogs.entries, traceId)).toBe(true);
    expect(await waitForLogEntries(notificationLogs.entries, traceId)).toBe(true);
  });

  it('2. generates a UUID v4 when x-request-id is missing and propagates it across services', async () => {
    const res = await request(apiApp).post('/internal-trace-test').send({});

    expect(res.status).toBe(200);
    const generatedId = res.headers['x-request-id'];
    expect(generatedId).toMatch(UUID_V4_REGEX);
    expect(res.body.requestId).toBe(generatedId);

    expect(await waitForLogEntries(apiLogs.entries, generatedId!)).toBe(true);
    expect(await waitForLogEntries(paymentLogs.entries, generatedId!)).toBe(true);
    expect(await waitForLogEntries(notificationLogs.entries, generatedId!)).toBe(true);
  });

  it('3. replaces an invalid x-request-id with a safe UUID v4 and propagates the safe ID', async () => {
    const invalidId = 'invalid id with spaces & !@#';
    const res = await request(apiApp)
      .post('/internal-trace-test')
      .set('X-Request-Id', invalidId)
      .send({});

    expect(res.status).toBe(200);
    const safeId = res.headers['x-request-id'];
    expect(safeId).toMatch(UUID_V4_REGEX);
    expect(safeId).not.toBe(invalidId);

    expect(apiLogs.entries.some((e) => e.requestId === invalidId)).toBe(false);
    expect(await waitForLogEntries(paymentLogs.entries, safeId!)).toBe(true);
    expect(await waitForLogEntries(notificationLogs.entries, safeId!)).toBe(true);
  });

  it('4. preserves x-request-id when Payment WebhookDispatcher sends a signed webhook back to API', async () => {
    const checkoutTraceId = 'checkout-webhook-trace-42';
    const observedHeaders: string[] = [];

    const mockDb = vi.fn(() => ({
      where: vi.fn(() => ({
        first: vi.fn().mockResolvedValue({
          id: 'del-1',
          event_id: randomUUID(),
          target_url: 'http://127.0.0.1:3000/api/v1/internal/webhooks/payment',
          payload: { status: 'succeeded' },
          status: 'pending',
          attempt_count: 0,
        }),
        whereNot: vi.fn(() => ({ update: vi.fn().mockResolvedValue(1) })),
      })),
    }));
    Object.assign(mockDb, { raw: vi.fn((s: string) => s) });

    const dispatcher = new WebhookDispatcher({
      database: mockDb as never,
      secret: 'webhook-trace-secret-at-least-32-chars',
      timeoutMs: 1000,
      logger: createPaymentLogger({ level: 'silent' }),
      fetchImpl: vi.fn(async (_url, init) => {
        const hdrs = init?.headers as Record<string, string>;
        observedHeaders.push(hdrs['X-Request-ID'] ?? '');
        return new Response(null, { status: 204 });
      }) as typeof fetch,
    });

    await expect(dispatcher.dispatch('del-1', checkoutTraceId)).resolves.toBe(true);
    expect(observedHeaders).toEqual([checkoutTraceId]);
  });

  it('5. isolates x-request-id across concurrent requests without cross-request leakage', async () => {
    const traceIds = Array.from({ length: 10 }, (_, i) => `concurrent-trace-${i + 1}`);
    const responses = await Promise.all(
      traceIds.map((id) =>
        request(apiApp).post('/internal-trace-test').set('X-Request-Id', id).send({}),
      ),
    );

    for (let i = 0; i < traceIds.length; i++) {
      const id = traceIds[i]!;
      expect(responses[i]!.status).toBe(200);
      expect(responses[i]!.headers['x-request-id']).toBe(id);
      expect(responses[i]!.body.requestId).toBe(id);
      expect(await waitForLogEntries(apiLogs.entries, id)).toBe(true);
      expect(await waitForLogEntries(paymentLogs.entries, id)).toBe(true);
      expect(await waitForLogEntries(notificationLogs.entries, id)).toBe(true);
    }
  });
});
