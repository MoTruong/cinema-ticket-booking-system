import { generateKeyPairSync } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Express } from 'express';
import { jwtVerify } from 'jose';
import type { Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadAuthConfig, type AuthConfig } from '../src/auth/config.js';
import { createKnexAuthRepository, type AuthRepository } from '../src/auth/repository.js';
import { parseApiEnv } from '../src/config/env.js';
import { createDbClient } from '../src/db/client.js';
import { createLogger } from '../src/lib/logger.js';
import {
  createHttpNotificationClient,
  loadNotificationClientConfig,
} from '../src/lib/notification-client.js';

const hasTestDatabase = Boolean(process.env.API_TEST_DATABASE_URL?.trim());

const ALLOWED_ORIGIN = 'http://localhost:5173';
const TEST_JWT_SECRET = '0123456789abcdef0123456789abcdef-pg-auth-integration';
const { privateKey: edPrivateKey, publicKey: edPublicKey } = generateKeyPairSync('ed25519');
const ED_PRIVATE_PEM = edPrivateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

function extractCookieValue(setCookieHeaders: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : setCookieHeaders
      ? [setCookieHeaders]
      : [];
  const prefix = `${name}=`;
  const found = list.find((cookie) => cookie.startsWith(prefix));
  if (!found) {
    throw new Error(`Expected Set-Cookie header starting with "${prefix}"`);
  }
  const valueEnd = found.indexOf(';');
  return decodeURIComponent(found.slice(prefix.length, valueEnd === -1 ? undefined : valueEnd));
}

function extractTokenFromUrl(urlValue: unknown): string {
  if (typeof urlValue !== 'string') {
    throw new Error('Expected URL string in notification payload');
  }
  const token = new URL(urlValue).searchParams.get('token');
  if (!token) {
    throw new Error(`Missing token param in ${urlValue}`);
  }
  return token;
}

describe.skipIf(!hasTestDatabase)('Auth & Profile API (PostgreSQL 17 integration)', () => {
  let db: Knex;
  let authConfig: AuthConfig;
  let authRepository: AuthRepository;
  let app: Express;
  let notificationServer: http.Server;
  let capturedNotifications: Array<{ type: string; payload: Record<string, unknown> }>;

  beforeAll(async () => {
    db = createDbClient('test');
    await db.migrate.latest();

    capturedNotifications = [];
    notificationServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        void (async () => {
          const token = req.headers.authorization?.slice('Bearer '.length) ?? '';
          await jwtVerify(token, edPublicKey, {
            algorithms: ['EdDSA'],
            issuer: 'core-api',
            audience: 'notification',
          });
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
            type: string;
            payload: Record<string, unknown>;
          };
          capturedNotifications.push(body);
          res.statusCode = 202;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              notificationId: '550e8400-e29b-41d4-a716-446655440000',
              status: 'queued',
            }),
          );
        })().catch(() => {
          res.statusCode = 401;
          res.end();
        });
      });
    });

    await new Promise<void>((resolve) => {
      notificationServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = notificationServer.address() as AddressInfo;

    const env = parseApiEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: ALLOWED_ORIGIN,
      RATE_LIMIT_WINDOW_MS: '60000',
      RATE_LIMIT_MAX: '500',
      TRUST_PROXY: 'false',
    });

    authConfig = loadAuthConfig({
      NODE_ENV: 'test',
      JWT_SECRET: TEST_JWT_SECRET,
      JWT_ISSUER: 'cinema-ticket-booking-system',
      JWT_AUDIENCE: 'cinema-ticket-booking-web',
      CORS_ORIGIN: ALLOWED_ORIGIN,
    });

    authRepository = createKnexAuthRepository(db);
    const notificationClient = createHttpNotificationClient(
      loadNotificationClientConfig({
        NOTIFICATION_SERVICE_URL: `http://127.0.0.1:${addr.port}`,
        SERVICE_TOKEN_PRIVATE_KEY: ED_PRIVATE_PEM,
      }),
    );

    app = createApp({
      env,
      logger: createLogger({ level: 'silent' }),
      database: db,
      authConfig,
      authRepository,
      notificationClient,
      authRateLimits: {
        login: { windowMs: 60_000, max: 20 },
        forgotPassword: { windowMs: 60_000, max: 3 },
      },
      authBcryptRounds: 4,
    });
  });

  beforeEach(async () => {
    capturedNotifications = [];
    await db('users').where('email', 'like', '%@auth-test.local').del();
  });

  afterAll(async () => {
    await db('users').where('email', 'like', '%@auth-test.local').del();
    await new Promise<void>((resolve) => {
      notificationServer.close(() => resolve());
    });
    await db.destroy();
  });

  it('persists hashed tokens, enforces unique email, rotates refresh tokens, and commits reuse detection in PostgreSQL', async () => {
    const invalidReg = await request(app).post('/api/v1/auth/register').send({
      email: 'invalid-email',
      password: 'short',
      fullName: '',
    });
    expect(invalidReg.status).toBe(400);
    expect(invalidReg.body.error.code).toBe('VALIDATION_ERROR');

    const email = 'pg-user@auth-test.local';
    const regRes = await request(app).post('/api/v1/auth/register').send({
      email,
      password: 'PgPassword123!',
      fullName: 'PG Integration User',
      phone: '0909888777',
    });
    expect(regRes.status).toBe(201);

    const dupRes = await request(app).post('/api/v1/auth/register').send({
      email: 'PG-USER@auth-test.local',
      password: 'PgPassword123!',
      fullName: 'Duplicate',
    });
    expect(dupRes.status).toBe(409);

    const verificationToken = extractTokenFromUrl(
      capturedNotifications[0]?.payload.verificationUrl,
    );
    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: verificationToken });
    expect(verifyRes.status).toBe(200);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email,
      password: 'PgPassword123!',
    });
    expect(loginRes.status).toBe(200);

    const userId = loginRes.body.user.id as string;
    const accessToken = loginRes.body.accessToken as string;
    const firstRefresh = extractCookieValue(loginRes.headers['set-cookie'], authConfig.cookieName);

    const originFail = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'https://attacker.example.com')
      .set('Cookie', `${authConfig.cookieName}=${firstRefresh}`);
    expect(originFail.status).toBe(403);

    const rotateRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${firstRefresh}`);
    expect(rotateRes.status).toBe(200);
    const secondRefresh = extractCookieValue(
      rotateRes.headers['set-cookie'],
      authConfig.cookieName,
    );

    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${firstRefresh}`);
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('AUTH_REFRESH_REUSE_DETECTED');

    const dbTokensAfterReuse = await db('refresh_tokens')
      .select('revoked_at', 'revoked_reason', 'replaced_by_token_id', 'token_hash')
      .where({ user_id: userId });
    expect(dbTokensAfterReuse).toHaveLength(2);
    expect(dbTokensAfterReuse.every((row) => row.revoked_at !== null)).toBe(true);
    expect(dbTokensAfterReuse.some((row) => row.revoked_reason === 'reuse_detected')).toBe(true);
    expect(dbTokensAfterReuse.every((row) => /^[0-9a-f]{64}$/.test(row.token_hash))).toBe(true);

    const secondAfterReuse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${secondRefresh}`);
    expect(secondAfterReuse.status).toBe(401);

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.headers['cache-control']).toBe('no-store');

    const patchRes = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ fullName: 'PG User Updated' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.fullName).toBe('PG User Updated');

    // Issue a pending reset token before change-password, verify it gets invalidated
    const preChangeForgot = await request(app).post('/api/v1/auth/forgot-password').send({ email });
    expect(preChangeForgot.status).toBe(200);

    const changePassRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        currentPassword: 'PgPassword123!',
        newPassword: 'PgUpdatedPassword123!',
      });
    expect(changePassRes.status).toBe(200);

    const unusedResetTokensAfterChange = await db('password_reset_tokens')
      .select('id')
      .where({ user_id: userId })
      .whereNull('used_at');
    expect(unusedResetTokensAfterChange).toHaveLength(0);

    // Rate limit 429 check on forgot-password (1 request already used above + 2 here = max 3)
    for (let i = 0; i < 2; i += 1) {
      const okForgot = await request(app).post('/api/v1/auth/forgot-password').send({ email });
      expect(okForgot.status).toBe(200);
    }
    const limitedForgot = await request(app).post('/api/v1/auth/forgot-password').send({ email });
    expect(limitedForgot.status).toBe(429);

    // Password reset revokes active refresh sessions
    const loginForReset = await request(app).post('/api/v1/auth/login').send({
      email,
      password: 'PgUpdatedPassword123!',
    });
    expect(loginForReset.status).toBe(200);
    const preResetCookie = extractCookieValue(
      loginForReset.headers['set-cookie'],
      authConfig.cookieName,
    );

    const resetToken = extractTokenFromUrl(capturedNotifications.at(-1)?.payload.resetUrl);
    const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
      token: resetToken,
      newPassword: 'PgFinalPassword123!',
    });
    expect(resetRes.status).toBe(200);

    const refreshAfterReset = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${preResetCookie}`);
    expect(refreshAfterReset.status).toBe(401);

    const passwordChangedRows = await db('refresh_tokens')
      .select('revoked_reason')
      .where({ user_id: userId, revoked_reason: 'password_changed' });
    expect(passwordChangedRows.length).toBeGreaterThanOrEqual(1);

    // Logout CSRF Origin check & revocation in PostgreSQL
    const loginForLogout = await request(app).post('/api/v1/auth/login').send({
      email,
      password: 'PgFinalPassword123!',
    });
    expect(loginForLogout.status).toBe(200);
    const logoutCookie = extractCookieValue(
      loginForLogout.headers['set-cookie'],
      authConfig.cookieName,
    );

    const badLogout = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', 'https://attacker.example.com')
      .set('Cookie', `${authConfig.cookieName}=${logoutCookie}`);
    expect(badLogout.status).toBe(403);

    const okLogout = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${logoutCookie}`);
    expect(okLogout.status).toBe(200);

    const logoutRows = await db('refresh_tokens')
      .select('revoked_reason')
      .where({ user_id: userId, revoked_reason: 'logout' });
    expect(logoutRows).toHaveLength(1);

    // Account lock revokes active refresh sessions
    const loginForLock = await request(app).post('/api/v1/auth/login').send({
      email,
      password: 'PgFinalPassword123!',
    });
    expect(loginForLock.status).toBe(200);
    const lockRefreshCookie = extractCookieValue(
      loginForLock.headers['set-cookie'],
      authConfig.cookieName,
    );

    await authRepository.lockUserAccountAndRevokeSessions(userId, new Date());
    const lockedRows = await db('refresh_tokens')
      .select('revoked_reason')
      .where({ user_id: userId, revoked_reason: 'account_locked' });
    expect(lockedRows.length).toBeGreaterThanOrEqual(1);

    const refreshAfterLock = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${lockRefreshCookie}`);
    expect(refreshAfterLock.status).toBe(401);
    expect(refreshAfterLock.body.error.code).toBe('AUTH_ACCOUNT_LOCKED');
  });

  it('prevents concurrent refresh TOCTOU race and revokes entire family under PostgreSQL row locks', async () => {
    const email = 'pg-race@auth-test.local';
    await request(app).post('/api/v1/auth/register').send({
      email,
      password: 'PgRacePassword123!',
      fullName: 'PG Race User',
    });

    const verificationToken = extractTokenFromUrl(
      capturedNotifications.at(-1)?.payload.verificationUrl,
    );
    await request(app).post('/api/v1/auth/verify-email').send({ token: verificationToken });

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email,
      password: 'PgRacePassword123!',
    });
    expect(loginRes.status).toBe(200);

    const userId = loginRes.body.user.id as string;
    const sharedCookie = extractCookieValue(loginRes.headers['set-cookie'], authConfig.cookieName);

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', ALLOWED_ORIGIN)
        .set('Cookie', `${authConfig.cookieName}=${sharedCookie}`),
      request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', ALLOWED_ORIGIN)
        .set('Cookie', `${authConfig.cookieName}=${sharedCookie}`),
    ]);

    const sorted = [resA, resB].sort((a, b) => a.status - b.status);
    expect(sorted[0]?.status).toBe(200);
    expect(sorted[1]?.status).toBe(401);
    expect(sorted[1]?.body.error.code).toBe('AUTH_REFRESH_REUSE_DETECTED');

    const winnerCookie = extractCookieValue(
      sorted[0]!.headers['set-cookie'],
      authConfig.cookieName,
    );

    const familyRows = await db('refresh_tokens')
      .select('revoked_at', 'revoked_reason')
      .where({ user_id: userId });
    expect(familyRows).toHaveLength(2);
    expect(familyRows.every((row) => row.revoked_at !== null)).toBe(true);
    expect(familyRows.some((row) => row.revoked_reason === 'reuse_detected')).toBe(true);

    const followUp = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${winnerCookie}`);
    expect(followUp.status).toBe(401);
  });
});
