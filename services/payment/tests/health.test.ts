import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/logger.js';

const env = { jsonBodyLimit: '100kb', logLevel: 'silent' as const };

describe('GET /health', () => {
  it('returns the established public health contract', async () => {
    const app = createApp({
      env,
      logger: createLogger({ level: 'silent' }),
      database: { raw: async () => undefined },
    });
    const response = await request(app).get('/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok', service: '@ctbs/payment' });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('does not require an API key', async () => {
    const app = createApp({ env, database: { raw: async () => undefined } });
    expect((await request(app).get('/health')).status).toBe(200);
  });

  it('returns 503 when PostgreSQL is unavailable', async () => {
    const app = createApp({
      env,
      database: { raw: async () => Promise.reject(new Error('offline')) },
    });
    expect((await request(app).get('/health')).status).toBe(503);
  });

  it('adds a safe request ID without starting an HTTP listener on import', async () => {
    const app = createApp({ env, database: { raw: async () => undefined } });
    const response = await request(app).get('/health').set('X-Request-Id', 'payment-test-1');
    expect(response.headers['x-request-id']).toBe('payment-test-1');
  });
});
