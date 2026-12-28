import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { parseApiEnv, parseBookingPolicy } from '../src/config/env.js';
import { buildDefaultOpenApiDocument, loadOpenApiDocument } from '../src/docs/openapi.js';
import { API_SERVICE_NAME, createLogger, resolveRequestId } from '../src/lib/logger.js';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createCaptureStream(): { stream: Writable; lines: () => Record<string, unknown>[] } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(String(chunk));
      callback();
    },
  });
  return {
    stream,
    lines: () =>
      chunks
        .join('')
        .trim()
        .split('\n')
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe('@ctbs/api env validation, logger & OpenAPI loader', () => {
  it('parseApiEnv parses defaults and normalizes multiple comma-separated CORS origins', () => {
    const env = parseApiEnv({
      CORS_ORIGIN: 'http://localhost:5173/, https://cinema.example.com, http://localhost:5173',
    });

    expect(env).toEqual({
      nodeEnv: 'development',
      port: 3000,
      logLevel: 'info',
      corsOrigins: ['http://localhost:5173', 'https://cinema.example.com'],
      jsonBodyLimit: '100kb',
      rateLimitWindowMs: 900_000,
      rateLimitMax: 300,
      authLoginRateLimitMax: 10,
      trustProxy: false,
    });
  });

  it('parseApiEnv honors AUTH_LOGIN_RATE_LIMIT_MAX only when NODE_ENV is test', () => {
    expect(
      parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', NODE_ENV: 'test' }).authLoginRateLimitMax,
    ).toBe(10);
    expect(
      parseApiEnv({
        CORS_ORIGIN: 'http://localhost:5173',
        NODE_ENV: 'test',
        AUTH_LOGIN_RATE_LIMIT_MAX: '60',
      }).authLoginRateLimitMax,
    ).toBe(60);

    for (const nonTestEnv of ['development', 'production'] as const) {
      expect(
        parseApiEnv({
          CORS_ORIGIN: 'http://localhost:5173',
          NODE_ENV: nonTestEnv,
          AUTH_LOGIN_RATE_LIMIT_MAX: '60',
        }).authLoginRateLimitMax,
      ).toBe(10);
      expect(
        parseApiEnv({
          CORS_ORIGIN: 'http://localhost:5173',
          NODE_ENV: nonTestEnv,
          AUTH_LOGIN_RATE_LIMIT_MAX: 'not-a-number',
        }).authLoginRateLimitMax,
      ).toBe(10);
    }

    for (const invalidLimit of ['0', '-5', 'abc', '10.5']) {
      expect(() =>
        parseApiEnv({
          CORS_ORIGIN: 'http://localhost:5173',
          NODE_ENV: 'test',
          AUTH_LOGIN_RATE_LIMIT_MAX: invalidLimit,
        }),
      ).toThrow(/AUTH_LOGIN_RATE_LIMIT_MAX/);
    }
  });

  it('parseApiEnv fails fast when CORS_ORIGIN is missing or blank', () => {
    expect(() => parseApiEnv({})).toThrow(/CORS_ORIGIN/);
    expect(() => parseApiEnv({ CORS_ORIGIN: '   ' })).toThrow(/CORS_ORIGIN/);
  });

  it('parseApiEnv rejects wildcard "*" in CORS_ORIGIN', () => {
    expect(() => parseApiEnv({ CORS_ORIGIN: '*' })).toThrow(/wildcard "\*"/i);
    expect(() =>
      parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173, https://*.example.com' }),
    ).toThrow(/wildcard "\*"/i);
  });

  it('parseApiEnv rejects invalid origin URLs with non-http protocols, paths, or queries', () => {
    expect(() => parseApiEnv({ CORS_ORIGIN: 'ftp://example.com' })).toThrow(/http: or https:/);
    expect(() => parseApiEnv({ CORS_ORIGIN: 'https://example.com/app' })).toThrow(
      /paths, queries, or hashes/,
    );
    expect(() => parseApiEnv({ CORS_ORIGIN: 'https://example.com?x=1' })).toThrow(
      /paths, queries, or hashes/,
    );
    expect(() => parseApiEnv({ CORS_ORIGIN: 'not-a-url' })).toThrow(/invalid origin URL/);
  });

  it('parseApiEnv falls back to PORT when API_PORT is missing or blank and prefers API_PORT', () => {
    expect(parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', PORT: '10000' }).port).toBe(10000);
    expect(
      parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', API_PORT: '  ', PORT: '10001' }).port,
    ).toBe(10001);
    expect(
      parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', API_PORT: '3000', PORT: '10000' }).port,
    ).toBe(3000);
  });

  it('parseApiEnv rejects invalid API_PORT values', () => {
    for (const invalidPort of ['0', '65536', '-1', 'abc', '3000.5']) {
      expect(() =>
        parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', API_PORT: invalidPort }),
      ).toThrow(/API_PORT/);
    }
  });

  it('parseApiEnv rejects invalid LOG_LEVEL, NODE_ENV, JSON_BODY_LIMIT, and rate-limit values', () => {
    expect(() =>
      parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', LOG_LEVEL: 'verbose' }),
    ).toThrow(/LOG_LEVEL/);
    expect(() =>
      parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', NODE_ENV: 'staging' }),
    ).toThrow(/NODE_ENV/);
    expect(() =>
      parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', JSON_BODY_LIMIT: '10gb' }),
    ).toThrow(/JSON_BODY_LIMIT/);
    expect(() =>
      parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', RATE_LIMIT_WINDOW_MS: '0' }),
    ).toThrow(/RATE_LIMIT_WINDOW_MS/);
    expect(() =>
      parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', RATE_LIMIT_MAX: '-5' }),
    ).toThrow(/RATE_LIMIT_MAX/);
    expect(() =>
      parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', TRUST_PROXY: 'maybe' }),
    ).toThrow(/TRUST_PROXY/);
  });

  it('parseApiEnv parses valid TRUST_PROXY settings', () => {
    expect(
      parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', TRUST_PROXY: 'true' }).trustProxy,
    ).toBe(true);
    expect(
      parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', TRUST_PROXY: 'false' }).trustProxy,
    ).toBe(false);
    expect(parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', TRUST_PROXY: '0' }).trustProxy).toBe(
      false,
    );
    expect(parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', TRUST_PROXY: '2' }).trustProxy).toBe(
      2,
    );
  });

  it('parseApiEnv normalizes optional API_PUBLIC_URL and rejects unsafe or malformed values', () => {
    expect(
      parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', API_PUBLIC_URL: '   ' }).apiPublicUrl,
    ).toBeUndefined();

    expect(
      parseApiEnv({
        CORS_ORIGIN: 'http://localhost:5173',
        API_PUBLIC_URL: 'https://api.cinema.example.com/',
      }).apiPublicUrl,
    ).toBe('https://api.cinema.example.com');

    expect(
      parseApiEnv({
        CORS_ORIGIN: 'http://localhost:5173',
        API_PUBLIC_URL: 'https://cinema.example.com/backend/',
      }).apiPublicUrl,
    ).toBe('https://cinema.example.com/backend');

    for (const invalidUrl of [
      'not-a-url',
      'javascript:alert(1)',
      'ftp://cinema.example.com',
      'https://user:pass@cinema.example.com',
      'https://cinema.example.com?foo=bar',
      'https://cinema.example.com#frag',
    ]) {
      expect(() =>
        parseApiEnv({ CORS_ORIGIN: 'http://localhost:5173', API_PUBLIC_URL: invalidUrl }),
      ).toThrow(/API_PUBLIC_URL/);
    }
  });

  it('resolveRequestId preserves safe IDs and generates UUID v4 for missing or unsafe values', () => {
    expect(resolveRequestId('req-trace_123.abc')).toBe('req-trace_123.abc');
    expect(resolveRequestId(['first-id', 'second-id'])).toBe('first-id');
    expect(resolveRequestId(undefined)).toMatch(UUID_V4_REGEX);
    expect(resolveRequestId('bad id with spaces\n')).toMatch(UUID_V4_REGEX);
  });

  it('parseBookingPolicy parses guest manage token grace hours and validates optional secret', () => {
    const defaults = parseBookingPolicy({});
    expect(defaults.guestManageGraceHoursAfterShowtime).toBe(24);
    expect(defaults.expirationSweepIntervalMs).toBe(30_000);
    expect(defaults.guestManageTokenSecret).toBeUndefined();

    const custom = parseBookingPolicy({
      BOOKING_GUEST_MANAGE_GRACE_HOURS: '48',
      BOOKING_EXPIRATION_SWEEP_INTERVAL_MS: '15000',
      BOOKING_GUEST_MANAGE_TOKEN_SECRET: 's'.repeat(32),
    });
    expect(custom.guestManageGraceHoursAfterShowtime).toBe(48);
    expect(custom.expirationSweepIntervalMs).toBe(15_000);
    expect(custom.guestManageTokenSecret).toBe('s'.repeat(32));

    expect(() => parseBookingPolicy({ BOOKING_GUEST_MANAGE_GRACE_HOURS: '0' })).toThrow(
      /BOOKING_GUEST_MANAGE_GRACE_HOURS/,
    );
    expect(() => parseBookingPolicy({ BOOKING_EXPIRATION_SWEEP_INTERVAL_MS: '0' })).toThrow(
      /BOOKING_EXPIRATION_SWEEP_INTERVAL_MS/,
    );
    expect(() => parseBookingPolicy({ BOOKING_EXPIRATION_SWEEP_INTERVAL_MS: 'abc' })).toThrow(
      /BOOKING_EXPIRATION_SWEEP_INTERVAL_MS/,
    );
    expect(() => parseBookingPolicy({ BOOKING_GUEST_MANAGE_TOKEN_SECRET: 'short' })).toThrow(
      /BOOKING_GUEST_MANAGE_TOKEN_SECRET/,
    );
  });

  it('createLogger writes structured JSON with service metadata and redacts sensitive fields', () => {
    const capture = createCaptureStream();
    const logger = createLogger({ level: 'info', destination: capture.stream });

    logger.info(
      {
        req: {
          headers: {
            authorization: 'Bearer top-secret-jwt',
            cookie: 'refreshToken=secret-cookie',
            'x-api-key': 'secret-api-key',
          },
          body: {
            guestManageToken: 'gst_body_secret_token',
          },
        },
        guestManageToken: 'gst_top_secret_token',
        guestManageUrl: 'https://aura.example.com/tickets/lookup?code=CNM-12345678&token=gst_url',
        payload: {
          password: 'PlainPassword123!',
          token: 'secret-token',
          apiKey: 'secret-key',
          guestManageToken: 'gst_payload_secret_token',
          guestManageUrl:
            'https://aura.example.com/tickets/lookup?code=CNM-12345678&token=gst_nested',
          safeField: 'visible',
        },
      },
      'Audit test log',
    );

    const entries = capture.lines();
    expect(entries).toHaveLength(1);
    const entry = entries[0]!;
    expect(entry.service).toBe(API_SERVICE_NAME);
    expect(entry.msg).toBe('Audit test log');

    const serialized = JSON.stringify(entry);
    expect(serialized).not.toContain('top-secret-jwt');
    expect(serialized).not.toContain('secret-cookie');
    expect(serialized).not.toContain('secret-api-key');
    expect(serialized).not.toContain('PlainPassword123!');
    expect(serialized).not.toContain('secret-token');
    expect(serialized).not.toContain('gst_body_secret_token');
    expect(serialized).not.toContain('gst_top_secret_token');
    expect(serialized).not.toContain('gst_payload_secret_token');
    expect(serialized).not.toContain('token=gst_url');
    expect(serialized).not.toContain('token=gst_nested');
    expect(serialized).toContain('[REDACTED]');
    expect(serialized).toContain('visible');
  });

  it('redacts req.body auth fields, nested password/token fields, and ticketQrCode', () => {
    const chunks: string[] = [];
    const logger = createLogger({
      level: 'info',
      destination: {
        write(chunk: string) {
          chunks.push(chunk);
        },
      } as never,
    });

    logger.info(
      {
        req: {
          body: {
            password: 'dummy_body_password_123',
            newPassword: 'dummy_new_password_456',
            currentPassword: 'dummy_current_password_789',
            token: 'dummy_body_token_abc',
          },
        },
        ticket: { ticketQrCode: 'TKT-DUMMY-QR-SECRET-001' },
        nested: {
          user: {
            password: 'dummy_deep_password_xyz',
            token: 'dummy_deep_token_uvw',
          },
        },
        safeField: 'still_visible',
      },
      'auth and ticket log',
    );

    const serialized = chunks.join('');
    expect(serialized).not.toContain('dummy_body_password_123');
    expect(serialized).not.toContain('dummy_new_password_456');
    expect(serialized).not.toContain('dummy_current_password_789');
    expect(serialized).not.toContain('dummy_body_token_abc');
    expect(serialized).not.toContain('TKT-DUMMY-QR-SECRET-001');
    expect(serialized).not.toContain('dummy_deep_password_xyz');
    expect(serialized).not.toContain('dummy_deep_token_uvw');
    expect(serialized).toContain('[REDACTED]');
    expect(serialized).toContain('still_visible');
  });

  it('buildDefaultOpenApiDocument and loadOpenApiDocument return valid OpenAPI 3.1.0 specs', async () => {
    const baseline = buildDefaultOpenApiDocument({ version: '0.1.0' });
    expect(baseline.openapi).toBe('3.1.0');
    expect(baseline.paths).toHaveProperty('/health');
    expect(baseline.components?.schemas).toHaveProperty('HealthResponse');
    expect(baseline.components?.schemas).toHaveProperty('ErrorResponse');

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ctbs-openapi-'));
    try {
      const validPath = path.join(tmpDir, 'valid.json');
      await fs.writeFile(validPath, JSON.stringify(baseline), 'utf8');
      const loaded = loadOpenApiDocument(validPath);
      expect(loaded.openapi).toBe('3.1.0');

      const invalidPath = path.join(tmpDir, 'invalid.json');
      await fs.writeFile(invalidPath, JSON.stringify({ openapi: '2.0', paths: {} }), 'utf8');
      expect(() => loadOpenApiDocument(invalidPath)).toThrow(/Invalid OpenAPI 3.1/);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
