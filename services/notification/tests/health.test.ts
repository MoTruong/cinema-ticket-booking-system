import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/logger.js';

describe('Notification health and HTTP logging', () => {
  it('redacts credentials in structured logs while preserving safe metadata', () => {
    const lines: string[] = [];
    const logger = createLogger('info', { write: (line) => lines.push(line) });
    logger.info(
      {
        requestId: 'redaction-test',
        token: 'private-service-token',
        req: { headers: { authorization: 'private-authorization' } },
        config: { password: 'private-password', databaseUrl: 'private-database-url' },
        smtp: { auth: { pass: 'private-smtp-password' } },
      },
      'Notification log test',
    );
    expect(lines.join('')).not.toContain('private-');
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
      requestId: 'redaction-test',
      token: '[REDACTED]',
      req: { headers: { authorization: '[REDACTED]' } },
      config: { password: '[REDACTED]', databaseUrl: '[REDACTED]' },
      smtp: { auth: { pass: '[REDACTED]' } },
    });
  });

  it('returns the public health contract and logs only request metadata', async () => {
    const lines: string[] = [];
    const logger = createLogger('info', { write: (line) => lines.push(line) });
    const database = { raw: vi.fn().mockResolvedValue({}) };
    const checkSmtp = vi.fn().mockResolvedValue(undefined);
    const app = createApp({ database, checkSmtp, logger });
    expect(database.raw).not.toHaveBeenCalled();
    expect(checkSmtp).not.toHaveBeenCalled();
    await request(app)
      .get('/health?value=private-query-fixture')
      .set('Authorization', 'Bearer private-token-fixture')
      .set('X-Request-Id', 'health-test')
      .expect('X-Request-Id', 'health-test')
      .expect('Cache-Control', 'no-store')
      .expect(200, { status: 'ok', service: '@ctbs/notification' });
    expect(database.raw).toHaveBeenCalledWith('select 1');
    expect(checkSmtp).toHaveBeenCalledOnce();
    expect(lines.join('')).not.toMatch(/private-query-fixture|private-token-fixture/);
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
      service: '@ctbs/notification',
      requestId: 'health-test',
      req: { method: 'GET', path: '/health' },
      res: { statusCode: 200 },
      responseTime: expect.any(Number),
    });
    await request(app).get('/health').expect(200);
  });
  it.each(['database', 'SMTP'])('returns safe 503 if %s is unavailable', async (dependency) => {
    const failure = new Error('sensitive-fixture');
    const app = createApp({
      database: {
        raw:
          dependency === 'database'
            ? vi.fn().mockRejectedValue(failure)
            : vi.fn().mockResolvedValue({}),
      },
      checkSmtp:
        dependency === 'SMTP'
          ? vi.fn().mockRejectedValue(failure)
          : vi.fn().mockResolvedValue(undefined),
      logger: createLogger('silent'),
    });
    await request(app)
      .get('/health')
      .expect('Cache-Control', 'no-store')
      .expect(503, { status: 'unavailable', service: '@ctbs/notification' });
  });
  it('imports the server without starting listeners or opening dependencies', async () => {
    const { start } = await import('../src/server.js');
    expect(start).toBeTypeOf('function');
  });
});
