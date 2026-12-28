import { Writable } from 'node:stream';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parsePaymentEnv } from '../src/config/env.js';
import { createLogger, resolveRequestId } from '../src/logger.js';

const validEnv = {
  INTERNAL_API_KEY: 'a-valid-internal-api-key',
  PAYMENT_WEBHOOK_SECRET: 'a-valid-webhook-secret-of-32-bytes',
  PAYMENT_CHECKOUT_TOKEN_SECRET: 'independent-checkout-token-secret-32chars',
};

describe('payment environment configuration', () => {
  it('parses safe defaults and independent secrets', () => {
    expect(parsePaymentEnv(validEnv)).toMatchObject({
      port: 3001,
      logLevel: 'info',
      webhookMaxAgeSeconds: 300,
      internalApiKey: validEnv.INTERNAL_API_KEY,
      webhookSecret: validEnv.PAYMENT_WEBHOOK_SECRET,
      checkoutTokenSecret: validEnv.PAYMENT_CHECKOUT_TOKEN_SECRET,
      checkoutRateLimit: 20,
      expirationSweepIntervalMs: 30_000,
      webhookRetrySweepIntervalMs: 10_000,
      webhookMaxAttempts: 5,
      trustProxy: false,
    });
    expect(
      parsePaymentEnv({
        ...validEnv,
        PAYMENT_EXPIRATION_SWEEP_INTERVAL_MS: '12000',
        PAYMENT_WEBHOOK_RETRY_SWEEP_INTERVAL_MS: '4500',
        PAYMENT_WEBHOOK_MAX_ATTEMPTS: '8',
      }),
    ).toMatchObject({
      expirationSweepIntervalMs: 12_000,
      webhookRetrySweepIntervalMs: 4_500,
      webhookMaxAttempts: 8,
    });
  });

  it('falls back to PORT when PAYMENT_PORT is missing and prefers PAYMENT_PORT', () => {
    expect(parsePaymentEnv({ ...validEnv, PORT: '10000' }).port).toBe(10000);
    expect(parsePaymentEnv({ ...validEnv, PAYMENT_PORT: '  ', PORT: '10001' }).port).toBe(10001);
    expect(parsePaymentEnv({ ...validEnv, PAYMENT_PORT: '3001', PORT: '10000' }).port).toBe(3001);
  });

  it('parses valid TRUST_PROXY values and applies them to Express app', () => {
    expect(parsePaymentEnv({ ...validEnv, TRUST_PROXY: 'false' }).trustProxy).toBe(false);
    expect(parsePaymentEnv({ ...validEnv, TRUST_PROXY: '0' }).trustProxy).toBe(false);
    expect(parsePaymentEnv({ ...validEnv, TRUST_PROXY: 'true' }).trustProxy).toBe(true);
    expect(parsePaymentEnv({ ...validEnv, TRUST_PROXY: '1' }).trustProxy).toBe(1);
    expect(parsePaymentEnv({ ...validEnv, TRUST_PROXY: '2' }).trustProxy).toBe(2);

    const appDefault = createApp({
      env: { jsonBodyLimit: '100kb', logLevel: 'silent' },
      database: { raw: async () => undefined },
    });
    expect(appDefault.get('trust proxy')).toBe(false);

    const appProxied = createApp({
      env: { jsonBodyLimit: '100kb', logLevel: 'silent', trustProxy: 1 },
      database: { raw: async () => undefined },
    });
    expect(appProxied.get('trust proxy')).toBe(1);
  });

  it.each([
    [{ ...validEnv, TRUST_PROXY: 'maybe' }, 'TRUST_PROXY'],
    [{ ...validEnv, INTERNAL_API_KEY: '' }, 'INTERNAL_API_KEY'],
    [{ ...validEnv, INTERNAL_API_KEY: 'not,a,valid,header,key' }, 'INTERNAL_API_KEY'],
    [{ ...validEnv, PAYMENT_WEBHOOK_SECRET: 'short' }, 'PAYMENT_WEBHOOK_SECRET'],
    [{ ...validEnv, PAYMENT_WEBHOOK_SECRET: ' '.repeat(32) }, 'PAYMENT_WEBHOOK_SECRET'],
    [{ ...validEnv, PAYMENT_WEBHOOK_SECRET: `${' '.repeat(31)}a` }, 'PAYMENT_WEBHOOK_SECRET'],
    [{ ...validEnv, PAYMENT_WEBHOOK_SECRET: validEnv.INTERNAL_API_KEY }, 'PAYMENT_WEBHOOK_SECRET'],
    [{ ...validEnv, PAYMENT_CHECKOUT_TOKEN_SECRET: 'short' }, 'PAYMENT_CHECKOUT_TOKEN_SECRET'],
    [
      { ...validEnv, PAYMENT_CHECKOUT_TOKEN_SECRET: validEnv.INTERNAL_API_KEY },
      'PAYMENT_CHECKOUT_TOKEN_SECRET',
    ],
    [
      { ...validEnv, PAYMENT_CHECKOUT_TOKEN_SECRET: validEnv.PAYMENT_WEBHOOK_SECRET },
      'PAYMENT_CHECKOUT_TOKEN_SECRET',
    ],
    [{ ...validEnv, PAYMENT_CHECKOUT_ORIGINS: 'not an origin' }, 'PAYMENT_CHECKOUT_ORIGINS'],
    [{ ...validEnv, PAYMENT_CHECKOUT_RATE_LIMIT: '0' }, 'PAYMENT_CHECKOUT_RATE_LIMIT'],
    [{ ...validEnv, PAYMENT_PORT: 'not-a-port' }, 'PAYMENT_PORT'],
    [
      { ...validEnv, PAYMENT_EXPIRATION_SWEEP_INTERVAL_MS: '0' },
      'PAYMENT_EXPIRATION_SWEEP_INTERVAL_MS',
    ],
    [
      { ...validEnv, PAYMENT_WEBHOOK_RETRY_SWEEP_INTERVAL_MS: '0' },
      'PAYMENT_WEBHOOK_RETRY_SWEEP_INTERVAL_MS',
    ],
    [{ ...validEnv, PAYMENT_WEBHOOK_MAX_ATTEMPTS: '0' }, 'PAYMENT_WEBHOOK_MAX_ATTEMPTS'],
    [{ ...validEnv, PAYMENT_WEBHOOK_MAX_AGE_SECONDS: '0' }, 'PAYMENT_WEBHOOK_MAX_AGE_SECONDS'],
  ])('fails closed for invalid configuration', (env, field) => {
    expect(() => parsePaymentEnv(env)).toThrow(field);
  });
});

describe('structured logging', () => {
  it('keeps request details useful without retaining headers, query, body or errors', async () => {
    let output = '';
    const destination = new Writable({
      write(chunk, _encoding, callback) {
        output += chunk.toString();
        callback();
      },
    });
    const app = createApp({
      env: { jsonBodyLimit: '100b', logLevel: 'info' },
      database: { raw: async () => undefined },
      logger: createLogger({ destination }),
      registerRoutes: (app) => {
        app.post('/test', () => {
          throw new Error('private-error-marker');
        });
      },
    });
    await request(app)
      .post('/test?token=private-query-marker')
      .set('Authorization', 'Bearer private-auth-marker')
      .set('X-Payment-Data', 'private-header-marker')
      .send({ reference: 'private-body-marker' })
      .expect(500);
    await request(app).post('/test').type('json').send('{"private-malformed-marker":').expect(400);
    await request(app)
      .post('/test')
      .send({ data: 'private-large-marker'.repeat(10) })
      .expect(413);
    expect(output).toContain('"url":"/test"');
    expect(output).toContain('"statusCode":500');
    expect(output).not.toContain('private-');
  });

  it('redacts S2S credentials and database URLs', () => {
    let output = '';
    const destination = new Writable({
      write(chunk, _encoding, callback) {
        output += chunk.toString();
        callback();
      },
    });
    const logger = createLogger({ level: 'info', destination });
    logger.info(
      {
        req: { headers: { 'x-api-key': 'never-log-this-key' } },
        config: {
          webhookSecret: 'never-log-this-hmac-secret',
          databaseUrl: 'postgresql://never-log-this-url',
        },
      },
      'redaction test',
    );

    expect(output).toContain('[REDACTED]');
    expect(output).not.toContain('never-log-this');
  });

  it('accepts safe request IDs and replaces unsafe values', () => {
    expect(resolveRequestId('core.request-1')).toBe('core.request-1');
    expect(resolveRequestId('contains spaces')).toMatch(/^[0-9a-f-]{36}$/);
    expect(resolveRequestId(['duplicate', 'headers'])).toMatch(/^[0-9a-f-]{36}$/);
  });
});
