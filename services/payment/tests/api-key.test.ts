import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiKeyMiddleware } from '../src/middleware/api-key.js';

const expectedKey = 'correct-internal-api-key';

function testApp() {
  const app = express();
  app.get('/protected', createApiKeyMiddleware(expectedKey), (_req, res) => res.json({ ok: true }));
  return app;
}

describe('timing-safe API key middleware', () => {
  it('accepts a valid key', async () => {
    const response = await request(testApp()).get('/protected').set('X-API-Key', expectedKey);
    expect(response.status).toBe(200);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['wrong', 'wrong-internal-api-key'],
    ['shorter', 'short'],
    ['longer', `${expectedKey}-with-extra-data`],
    ['comma-joined duplicate representation', `${expectedKey}, ${expectedKey}`],
  ])('rejects a %s key without throwing', async (_name, value) => {
    let call = request(testApp()).get('/protected');
    if (value !== undefined) call = call.set('X-API-Key', value);
    const response = await call;
    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'UNAUTHORIZED', message: 'Invalid service credentials' },
    });
  });

  it('rejects duplicated header fields', async () => {
    const response = await request(testApp())
      .get('/protected')
      .set('X-API-Key', [expectedKey, expectedKey] as unknown as string);
    expect(response.status).toBe(401);
  });

  it('fails closed when the expected key is absent', () => {
    expect(() => createApiKeyMiddleware('')).toThrow('must be configured');
  });
});
