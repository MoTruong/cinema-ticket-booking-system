import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { parsePaymentEnv } from '../src/config/env.js';
import { createLogger, resolveRequestId } from '../src/logger.js';

const validEnv = {
  INTERNAL_API_KEY: 'a-valid-internal-api-key',
  PAYMENT_WEBHOOK_SECRET: 'a-valid-webhook-secret-of-32-bytes',
};

describe('payment environment configuration', () => {
  it('parses safe defaults and independent secrets', () => {
    expect(parsePaymentEnv(validEnv)).toMatchObject({
      port: 3001,
      logLevel: 'info',
      webhookMaxAgeSeconds: 300,
      internalApiKey: validEnv.INTERNAL_API_KEY,
      webhookSecret: validEnv.PAYMENT_WEBHOOK_SECRET,
    });
  });

  it.each([
    [{ ...validEnv, INTERNAL_API_KEY: '' }, 'INTERNAL_API_KEY'],
    [{ ...validEnv, PAYMENT_WEBHOOK_SECRET: 'short' }, 'PAYMENT_WEBHOOK_SECRET'],
    [{ ...validEnv, PAYMENT_PORT: 'not-a-port' }, 'PAYMENT_PORT'],
    [{ ...validEnv, PAYMENT_WEBHOOK_MAX_AGE_SECONDS: '0' }, 'PAYMENT_WEBHOOK_MAX_AGE_SECONDS'],
  ])('fails closed for invalid configuration', (env, field) => {
    expect(() => parsePaymentEnv(env)).toThrow(field);
  });
});

describe('structured logging', () => {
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
