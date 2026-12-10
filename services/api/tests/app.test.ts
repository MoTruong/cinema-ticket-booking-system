import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp, type CreateAppOptions } from '../src/app.js';
import { parseApiEnv } from '../src/config/env.js';
import { AppError } from '../src/lib/errors.js';
import { API_SERVICE_NAME, createLogger } from '../src/lib/logger.js';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function buildTestApp(overrides: Partial<CreateAppOptions> = {}) {
  const env =
    overrides.env ??
    parseApiEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      JSON_BODY_LIMIT: '1kb',
      RATE_LIMIT_WINDOW_MS: '60000',
      RATE_LIMIT_MAX: '50',
      TRUST_PROXY: 'false',
    });

  const logger = overrides.logger ?? createLogger({ level: 'silent' });

  return createApp({
    env,
    logger,
    ...overrides,
  });
}

describe('@ctbs/api HTTP skeleton integration', () => {
  it('GET /health returns 200 with skipped database check when no DB client is attached', async () => {
    const app = buildTestApp();
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-request-id']).toMatch(UUID_V4_REGEX);
    expect(res.body).toMatchObject({
      status: 'ok',
      service: API_SERVICE_NAME,
      checks: { database: 'skipped' },
    });
  });

  it('GET /health returns 200 when database probe succeeds', async () => {
    const app = buildTestApp({
      database: {
        raw: async () => ({ rows: [{ '?column?': 1 }] }),
      },
    });

    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: 'ok',
      service: API_SERVICE_NAME,
      checks: { database: 'ok' },
    });
  });

  it('GET /health returns 503 without leaking database connection details when probe fails', async () => {
    const app = buildTestApp({
      database: {
        raw: async () => {
          throw new Error('ECONNREFUSED postgres://internal-secret-host:5432');
        },
      },
    });

    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({
      status: 'unavailable',
      service: API_SERVICE_NAME,
      checks: { database: 'error' },
    });
    expect(JSON.stringify(res.body)).not.toContain('ECONNREFUSED');
    expect(JSON.stringify(res.body)).not.toContain('internal-secret-host');
  });

  it('GET /docs/ serves Swagger UI HTML and GET /docs/openapi.json serves OpenAPI 3.1.0 spec', async () => {
    const app = buildTestApp();

    const htmlRes = await request(app).get('/docs/');
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers['content-type']).toContain('text/html');
    expect(htmlRes.headers['content-security-policy']).toContain("'unsafe-inline'");
    expect(htmlRes.text.toLowerCase()).toContain('swagger-ui');

    const jsonRes = await request(app).get('/docs/openapi.json');
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers['content-type']).toContain('application/json');
    expect(jsonRes.body.openapi).toBe('3.1.0');
    expect(jsonRes.body.paths['/health']).toHaveProperty('get');
    expect(jsonRes.body.paths['/api/v1/movies']).toHaveProperty('get');
    expect(jsonRes.body.paths['/api/v1/internal/webhooks/payment']).toHaveProperty('post');
  });

  it('applies Helmet security headers and suppresses X-Powered-By on API endpoints', async () => {
    const app = buildTestApp();
    const res = await request(app).get('/health');

    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
  });

  it('enforces strict CORS allowlist and handles preflight requests', async () => {
    const app = buildTestApp();

    const allowedRes = await request(app).get('/health').set('Origin', 'http://localhost:5173');
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowedRes.headers['access-control-allow-credentials']).toBe('true');

    const preflightRes = await request(app)
      .options('/health')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET');
    expect(preflightRes.status).toBe(204);
    expect(preflightRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const blockedRes = await request(app).get('/health').set('Origin', 'https://evil.example.com');
    expect(blockedRes.status).toBe(200);
    expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('echoes valid X-Request-Id header and includes it in error responses', async () => {
    const app = buildTestApp();
    const res = await request(app).get('/unknown-endpoint').set('X-Request-Id', 'trace-abc-999');

    expect(res.status).toBe(404);
    expect(res.headers['x-request-id']).toBe('trace-abc-999');
    expect(res.body).toEqual({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'Resource not found',
      },
      requestId: 'trace-abc-999',
    });
  });

  it('returns 400 INVALID_JSON for malformed JSON bodies', async () => {
    const app = buildTestApp({
      registerRoutes: (expressApp) => {
        expressApp.post('/echo', (req, res) => {
          res.status(200).json(req.body);
        });
      },
    });

    const res = await request(app)
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({
      code: 'INVALID_JSON',
      message: 'Malformed JSON request body',
    });
  });

  it('returns 413 PAYLOAD_TOO_LARGE when request body exceeds configured limit', async () => {
    const app = buildTestApp({
      registerRoutes: (expressApp) => {
        expressApp.post('/echo', (req, res) => {
          res.status(200).json(req.body);
        });
      },
    });

    const res = await request(app)
      .post('/echo')
      .send({ data: 'x'.repeat(2048) });

    expect(res.status).toBe(413);
    expect(res.body.error).toEqual({
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request body exceeds maximum allowed size',
    });
  });

  it('enforces global rate limiting with 429 while skipping /health probes', async () => {
    const app = buildTestApp({
      env: parseApiEnv({
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        CORS_ORIGIN: 'http://localhost:5173',
        JSON_BODY_LIMIT: '1kb',
        RATE_LIMIT_WINDOW_MS: '60000',
        RATE_LIMIT_MAX: '2',
        TRUST_PROXY: 'false',
      }),
      registerRoutes: (expressApp) => {
        expressApp.get('/ping', (_req, res) => {
          res.status(200).json({ ok: true });
        });
      },
    });

    expect((await request(app).get('/ping')).status).toBe(200);
    expect((await request(app).get('/ping')).status).toBe(200);

    const limitedRes = await request(app).get('/ping');
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.body.error).toEqual({
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests, please try again later',
    });

    const healthRes = await request(app).get('/health');
    expect(healthRes.status).toBe(200);
  });

  it('masks unexpected 500 errors without exposing stack traces or internal details', async () => {
    const app = buildTestApp({
      registerRoutes: (expressApp) => {
        expressApp.get('/boom', async () => {
          throw new Error('SELECT * FROM users failed: password_hash leak');
        });
      },
    });

    const res = await request(app).get('/boom');

    expect(res.status).toBe(500);
    expect(res.body.error).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
    });
    expect(JSON.stringify(res.body)).not.toContain('password_hash');
    expect(JSON.stringify(res.body)).not.toContain('SELECT');
  });

  it('formats AppError and duck-typed client domain errors cleanly', async () => {
    const app = buildTestApp({
      registerRoutes: (expressApp) => {
        expressApp.get('/app-error', () => {
          throw new AppError(409, 'SEAT_ALREADY_HELD', 'Seat is currently held by another user');
        });
        expressApp.get('/auth-like-error', () => {
          throw Object.assign(new Error('Invalid access token'), {
            statusCode: 401,
            code: 'AUTH_INVALID_TOKEN',
            publicMessage: 'Invalid access token',
          });
        });
      },
    });

    const appErrRes = await request(app).get('/app-error');
    expect(appErrRes.status).toBe(409);
    expect(appErrRes.body.error).toEqual({
      code: 'SEAT_ALREADY_HELD',
      message: 'Seat is currently held by another user',
    });

    const authErrRes = await request(app).get('/auth-like-error');
    expect(authErrRes.status).toBe(401);
    expect(authErrRes.body.error).toEqual({
      code: 'AUTH_INVALID_TOKEN',
      message: 'Invalid access token',
    });
  });
});
