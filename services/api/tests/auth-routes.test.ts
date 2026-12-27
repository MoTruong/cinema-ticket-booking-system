import { generateKeyPairSync } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { decodeJwt, decodeProtectedHeader, jwtVerify } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadAuthConfig, type AuthConfig } from '../src/auth/config.js';
import { parseApiEnv } from '../src/config/env.js';
import { createLogger } from '../src/lib/logger.js';
import {
  createHttpNotificationClient,
  loadNotificationClientConfig,
} from '../src/lib/notification-client.js';
import type { AuthRateLimitConfig } from '../src/routes/auth.js';
import { createInMemoryAuthRepository } from './helpers/in-memory-auth-repository.js';

const TEST_JWT_SECRET = '0123456789abcdef0123456789abcdef-auth-integration';
const ALLOWED_ORIGIN = 'http://localhost:5173';
const EVIL_ORIGIN = 'https://evil.example.com';

const { privateKey: edPrivateKey, publicKey: edPublicKey } = generateKeyPairSync('ed25519');
const ED_PRIVATE_PEM = edPrivateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

interface CapturedNotification {
  requestId: string | undefined;
  body: {
    type: string;
    recipientEmail: string;
    recipientName: string;
    payload: Record<string, unknown>;
  };
}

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

function findSetCookieHeader(
  setCookieHeaders: string[] | string | undefined,
  name: string,
): string | undefined {
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : setCookieHeaders
      ? [setCookieHeaders]
      : [];
  return list.find((cookie) => cookie.startsWith(`${name}=`));
}

function extractTokenFromUrl(urlValue: unknown): string {
  if (typeof urlValue !== 'string') {
    throw new Error('Expected action URL string in notification payload');
  }
  const parsed = new URL(urlValue);
  const token = parsed.searchParams.get('token');
  if (!token) {
    throw new Error(`Missing token query param in URL: ${urlValue}`);
  }
  return token;
}

describe('@ctbs/api Auth & Profile HTTP integration (Supertest + Ed25519 Notification)', () => {
  let notificationServer: http.Server;
  let notificationUrl: string;
  let capturedNotifications: CapturedNotification[];

  beforeAll(async () => {
    capturedNotifications = [];
    notificationServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        void (async () => {
          const authHeader = req.headers.authorization;
          const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : '';
          await jwtVerify(token, edPublicKey, {
            algorithms: ['EdDSA'],
            issuer: 'core-api',
            audience: 'notification',
          });

          const body = JSON.parse(
            Buffer.concat(chunks).toString('utf8'),
          ) as CapturedNotification['body'];
          capturedNotifications.push({
            requestId: req.headers['x-request-id'] as string | undefined,
            body,
          });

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
          res.end(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Invalid S2S JWT' } }));
        });
      });
    });

    await new Promise<void>((resolve) => {
      notificationServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = notificationServer.address() as AddressInfo;
    notificationUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      notificationServer.close(() => resolve());
    });
  });

  beforeEach(() => {
    capturedNotifications = [];
  });

  function buildTestContext(options?: {
    envOverrides?: Record<string, string>;
    directEnvPatch?: Partial<ReturnType<typeof parseApiEnv>>;
    authOverrides?: Record<string, string>;
    rateLimits?: AuthRateLimitConfig;
    now?: () => Date;
  }) {
    const parsedEnv = parseApiEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: ALLOWED_ORIGIN,
      RATE_LIMIT_WINDOW_MS: '60000',
      RATE_LIMIT_MAX: '500',
      TRUST_PROXY: 'false',
      ...options?.envOverrides,
    });
    const env = options?.directEnvPatch ? { ...parsedEnv, ...options.directEnvPatch } : parsedEnv;

    const authConfig: AuthConfig = loadAuthConfig({
      NODE_ENV: 'test',
      JWT_SECRET: TEST_JWT_SECRET,
      JWT_ISSUER: 'cinema-ticket-booking-system',
      JWT_AUDIENCE: 'cinema-ticket-booking-web',
      CORS_ORIGIN: ALLOWED_ORIGIN,
      ...options?.authOverrides,
    });

    const repository = createInMemoryAuthRepository();
    const notificationClient = createHttpNotificationClient(
      loadNotificationClientConfig({
        NOTIFICATION_SERVICE_URL: notificationUrl,
        SERVICE_TOKEN_PRIVATE_KEY: ED_PRIVATE_PEM,
      }),
    );

    const app = createApp({
      env,
      logger: createLogger({ level: 'silent' }),
      authConfig,
      authRepository: repository,
      notificationClient,
      authRateLimits: options?.rateLimits,
      authBcryptRounds: 4,
      authClock: options?.now,
    });

    return { app, authConfig, repository };
  }

  async function registerAndVerifyCustomer(
    app: ReturnType<typeof createApp>,
    email = 'customer@example.com',
    password = 'CinemaPassword123!',
  ) {
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Request-Id', 'req-register-1')
      .send({
        email,
        password,
        fullName: 'Nguyen Van A',
        phone: '0901234567',
      });
    expect(regRes.status).toBe(201);

    const lastEmail = capturedNotifications.at(-1);
    expect(lastEmail?.body.type).toBe('email_verification');
    const token = extractTokenFromUrl(lastEmail?.body.payload.verificationUrl);

    const verifyRes = await request(app).post('/api/v1/auth/verify-email').send({ token });
    expect(verifyRes.status).toBe(200);
    return { email, password, verificationToken: token };
  }

  it('registers, verifies email once, blocks unverified login, and rejects duplicate emails (409)', async () => {
    const { app, repository } = buildTestContext();

    const invalidRes = await request(app).post('/api/v1/auth/register').send({
      email: 'not-an-email',
      password: 'short',
      fullName: '',
    });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.headers['cache-control']).toBe('no-store');
    expect(invalidRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(invalidRes.body.error.details)).toBe(true);

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .set('X-Request-Id', 'req-reg-001')
      .send({
        email: 'Customer@Example.com',
        password: 'CinemaPassword123!',
        fullName: 'Nguyen Van A',
        phone: '0901234567',
      });

    expect(regRes.status).toBe(201);
    expect(regRes.headers['cache-control']).toBe('no-store');
    expect(capturedNotifications).toHaveLength(1);
    expect(capturedNotifications[0]?.requestId).toBe('req-reg-001');
    expect(capturedNotifications[0]?.body.type).toBe('email_verification');
    expect(capturedNotifications[0]?.body.recipientEmail).toBe('customer@example.com');

    const storedUser = await repository.findUserByEmail('customer@example.com');
    expect(storedUser).not.toBeNull();
    expect(storedUser?.passwordHash).not.toBe('CinemaPassword123!');
    expect(storedUser?.isEmailVerified).toBe(false);

    const dupRes = await request(app).post('/api/v1/auth/register').send({
      email: 'CUSTOMER@example.com',
      password: 'CinemaPassword123!',
      fullName: 'Duplicate User',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('EMAIL_ALREADY_EXISTS');

    const unverifiedLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'customer@example.com',
      password: 'CinemaPassword123!',
    });
    expect(unverifiedLogin.status).toBe(401);
    expect(unverifiedLogin.body.error.code).toBe('AUTH_EMAIL_NOT_VERIFIED');

    const badVerify = await request(app).post('/api/v1/auth/verify-email').send({
      token: 'invalid-token-that-does-not-exist-12345',
    });
    expect(badVerify.status).toBe(400);
    expect(badVerify.body.error.code).toBe('AUTH_INVALID_VERIFICATION_TOKEN');

    const rawVerificationToken = extractTokenFromUrl(
      capturedNotifications[0]?.body.payload.verificationUrl,
    );
    const verifications = repository.getVerificationTokensForUser(storedUser!.id);
    expect(verifications[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(verifications[0]?.tokenHash).not.toBe(rawVerificationToken);

    const verifyRes = await request(app).post('/api/v1/auth/verify-email').send({
      token: rawVerificationToken,
    });
    expect(verifyRes.status).toBe(200);

    const replayVerify = await request(app).post('/api/v1/auth/verify-email').send({
      token: rawVerificationToken,
    });
    expect(replayVerify.status).toBe(400);
  });

  it('logs in with 15m HS256 JWT, sanitized DTO, Cache-Control: no-store, and strict cookie attributes', async () => {
    const { app, authConfig } = buildTestContext({
      authOverrides: {
        NODE_ENV: 'production',
        AUTH_COOKIE_SECURE: 'true',
      },
    });

    await registerAndVerifyCustomer(app);

    const badPayload = await request(app).post('/api/v1/auth/login').send({ email: 'bad' });
    expect(badPayload.status).toBe(400);

    const wrongPass = await request(app).post('/api/v1/auth/login').send({
      email: 'customer@example.com',
      password: 'WrongPassword123!',
    });
    expect(wrongPass.status).toBe(401);
    expect(wrongPass.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'customer@example.com',
      password: 'CinemaPassword123!',
    });

    expect(loginRes.status).toBe(200);
    expect(loginRes.headers['cache-control']).toBe('no-store');
    expect(loginRes.body.tokenType).toBe('Bearer');
    expect(loginRes.body.expiresInSeconds).toBe(900);
    expect(loginRes.body.user).not.toHaveProperty('passwordHash');
    expect(loginRes.body.user).not.toHaveProperty('password_hash');
    expect(loginRes.body.user.email).toBe('customer@example.com');
    expect(loginRes.body.user.role).toBe('customer');

    const header = decodeProtectedHeader(loginRes.body.accessToken as string);
    const claims = decodeJwt(loginRes.body.accessToken as string);
    expect(header.alg).toBe('HS256');
    expect(claims.iss).toBe(authConfig.jwtIssuer);
    expect(claims.aud).toBe(authConfig.jwtAudience);
    expect((claims.exp ?? 0) - (claims.iat ?? 0)).toBe(900);

    const setCookie = findSetCookieHeader(loginRes.headers['set-cookie'], authConfig.cookieName);
    expect(setCookie).toBeDefined();
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Path=/api/v1/auth');
  });

  it('enforces Origin CSRF check, rotates refresh tokens, and revokes entire family on reuse detection', async () => {
    const { app, authConfig, repository } = buildTestContext();
    await registerAndVerifyCustomer(app);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'customer@example.com',
      password: 'CinemaPassword123!',
    });
    const firstRefreshToken = extractCookieValue(
      loginRes.headers['set-cookie'],
      authConfig.cookieName,
    );
    const userId = loginRes.body.user.id as string;

    // Missing or disallowed Origin on cookie endpoints -> 403
    const missingOriginRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `${authConfig.cookieName}=${firstRefreshToken}`);
    expect(missingOriginRefresh.status).toBe(403);
    expect(missingOriginRefresh.body.error.code).toBe('AUTH_CSRF_ORIGIN_FORBIDDEN');

    const evilOriginLogout = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', EVIL_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${firstRefreshToken}`);
    expect(evilOriginLogout.status).toBe(403);
    expect(evilOriginLogout.body.error.code).toBe('AUTH_CSRF_ORIGIN_FORBIDDEN');

    // Missing cookie -> 401
    const missingCookieRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN);
    expect(missingCookieRefresh.status).toBe(401);

    // Valid rotation -> 200 with new cookie & 15m JWT
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${firstRefreshToken}`);
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.headers['cache-control']).toBe('no-store');
    expect(refreshRes.body.expiresInSeconds).toBe(900);

    const secondRefreshToken = extractCookieValue(
      refreshRes.headers['set-cookie'],
      authConfig.cookieName,
    );
    expect(secondRefreshToken).not.toBe(firstRefreshToken);

    // Reuse detection: replay firstRefreshToken -> 401 and revokes secondRefreshToken too!
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${firstRefreshToken}`);
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('AUTH_REFRESH_REUSE_DETECTED');
    expect(findSetCookieHeader(reuseRes.headers['set-cookie'], authConfig.cookieName)).toContain(
      'Expires=Thu, 01 Jan 1970',
    );

    const tokensAfterReuse = repository.getRefreshTokensForUser(userId);
    expect(tokensAfterReuse).toHaveLength(2);
    expect(tokensAfterReuse.every((t) => t.revokedAt !== null)).toBe(true);
    expect(tokensAfterReuse.some((t) => t.revokedReason === 'reuse_detected')).toBe(true);

    const secondAfterReuse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${secondRefreshToken}`);
    expect(secondAfterReuse.status).toBe(401);

    // Fresh login -> logout revokes token and clears cookie
    const login2 = await request(app).post('/api/v1/auth/login').send({
      email: 'customer@example.com',
      password: 'CinemaPassword123!',
    });
    const thirdRefreshToken = extractCookieValue(
      login2.headers['set-cookie'],
      authConfig.cookieName,
    );

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${thirdRefreshToken}`);
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers['cache-control']).toBe('no-store');
    expect(findSetCookieHeader(logoutRes.headers['set-cookie'], authConfig.cookieName)).toContain(
      'Expires=Thu, 01 Jan 1970',
    );

    const refreshAfterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${thirdRefreshToken}`);
    expect(refreshAfterLogout.status).toBe(401);
  });

  it('handles forgot-password without enumeration and revokes all refresh tokens on reset-password', async () => {
    const { app, authConfig, repository } = buildTestContext();
    await registerAndVerifyCustomer(app);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'customer@example.com',
      password: 'CinemaPassword123!',
    });
    const refreshToken = extractCookieValue(loginRes.headers['set-cookie'], authConfig.cookieName);
    const userId = loginRes.body.user.id as string;

    const badForgot = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'x' });
    expect(badForgot.status).toBe(400);

    // Non-existent email returns generic 200 without sending email
    capturedNotifications = [];
    const unknownForgot = await request(app).post('/api/v1/auth/forgot-password').send({
      email: 'nobody@example.com',
    });
    expect(unknownForgot.status).toBe(200);
    expect(capturedNotifications).toHaveLength(0);

    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .set('X-Request-Id', 'req-forgot-001')
      .send({ email: 'customer@example.com' });
    expect(forgotRes.status).toBe(200);
    expect(forgotRes.headers['cache-control']).toBe('no-store');
    expect(capturedNotifications).toHaveLength(1);
    expect(capturedNotifications[0]?.requestId).toBe('req-forgot-001');
    expect(capturedNotifications[0]?.body.type).toBe('password_reset');

    const resetToken = extractTokenFromUrl(capturedNotifications[0]?.body.payload.resetUrl);

    const badReset = await request(app).post('/api/v1/auth/reset-password').send({
      token: 'nonexistent-reset-token-123456',
      newPassword: 'NewCinemaPassword123!',
    });
    expect(badReset.status).toBe(400);
    expect(badReset.body.error.code).toBe('AUTH_INVALID_RESET_TOKEN');

    const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
      token: resetToken,
      newPassword: 'NewCinemaPassword123!',
    });
    expect(resetRes.status).toBe(200);
    expect(resetRes.headers['cache-control']).toBe('no-store');

    // Old refresh token revoked with password_changed
    const tokens = repository.getRefreshTokensForUser(userId);
    expect(tokens.every((t) => t.revokedReason === 'password_changed')).toBe(true);

    const refreshAfterReset = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${refreshToken}`);
    expect(refreshAfterReset.status).toBe(401);

    // Replay reset token fails
    const replayReset = await request(app).post('/api/v1/auth/reset-password').send({
      token: resetToken,
      newPassword: 'AnotherPassword123!',
    });
    expect(replayReset.status).toBe(400);

    // Old password rejected, new password succeeds
    const oldLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'customer@example.com',
      password: 'CinemaPassword123!',
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'customer@example.com',
      password: 'NewCinemaPassword123!',
    });
    expect(newLogin.status).toBe(200);
  });

  it('serves GET/PATCH /auth/me with Cache-Control: no-store and revokes sessions on change-password and account lock', async () => {
    const { app, authConfig, repository } = buildTestContext();
    await registerAndVerifyCustomer(app);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'customer@example.com',
      password: 'CinemaPassword123!',
    });
    const accessToken = loginRes.body.accessToken as string;
    const refreshToken = extractCookieValue(loginRes.headers['set-cookie'], authConfig.cookieName);
    const userId = loginRes.body.user.id as string;

    const unauthMe = await request(app).get('/api/v1/auth/me');
    expect(unauthMe.status).toBe(401);
    expect(unauthMe.body.error.code).toBe('AUTH_MISSING_TOKEN');

    const unauthPatch = await request(app)
      .patch('/api/v1/auth/me')
      .send({ fullName: 'Missing Token' });
    expect(unauthPatch.status).toBe(401);
    expect(unauthPatch.body.error.code).toBe('AUTH_MISSING_TOKEN');

    const unauthChangePass = await request(app)
      .post('/api/v1/auth/change-password')
      .send({ currentPassword: 'a', newPassword: 'NewPassword123!' });
    expect(unauthChangePass.status).toBe(401);
    expect(unauthChangePass.body.error.code).toBe('AUTH_MISSING_TOKEN');

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.headers['cache-control']).toBe('no-store');
    expect(meRes.body.email).toBe('customer@example.com');
    expect(meRes.body).not.toHaveProperty('passwordHash');

    const invalidPatch = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({});
    expect(invalidPatch.status).toBe(400);

    const patchRes = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        fullName: 'Nguyen Van Updated',
        phone: null,
        role: 'admin',
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.headers['cache-control']).toBe('no-store');
    expect(patchRes.body.fullName).toBe('Nguyen Van Updated');
    expect(patchRes.body.phone).toBeNull();
    expect(patchRes.body.role).toBe('customer');

    const wrongChangePass = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        currentPassword: 'WrongPassword123!',
        newPassword: 'UpdatedPassword123!',
      });
    expect(wrongChangePass.status).toBe(401);

    const sameChangePass = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        currentPassword: 'CinemaPassword123!',
        newPassword: 'CinemaPassword123!',
      });
    expect(sameChangePass.status).toBe(400);
    expect(sameChangePass.body.error.code).toBe('AUTH_PASSWORD_UNCHANGED');

    // Issue a password reset token before changing password, then confirm change-password invalidates it
    capturedNotifications = [];
    const preChangeForgot = await request(app).post('/api/v1/auth/forgot-password').send({
      email: 'customer@example.com',
    });
    expect(preChangeForgot.status).toBe(200);
    const staleResetToken = extractTokenFromUrl(capturedNotifications[0]?.body.payload.resetUrl);

    const changePassRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        currentPassword: 'CinemaPassword123!',
        newPassword: 'UpdatedPassword123!',
      });
    expect(changePassRes.status).toBe(200);
    expect(changePassRes.headers['cache-control']).toBe('no-store');
    expect(
      findSetCookieHeader(changePassRes.headers['set-cookie'], authConfig.cookieName),
    ).toContain('Expires=Thu, 01 Jan 1970');

    const useInvalidatedReset = await request(app).post('/api/v1/auth/reset-password').send({
      token: staleResetToken,
      newPassword: 'AnotherPassword123!',
    });
    expect(useInvalidatedReset.status).toBe(400);
    expect(useInvalidatedReset.body.error.code).toBe('AUTH_INVALID_RESET_TOKEN');

    const refreshAfterChange = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${refreshToken}`);
    expect(refreshAfterChange.status).toBe(401);

    // Log in again, issue a pending reset token, then lock the user and verify all endpoints reject
    const loginAfterChange = await request(app).post('/api/v1/auth/login').send({
      email: 'customer@example.com',
      password: 'UpdatedPassword123!',
    });
    expect(loginAfterChange.status).toBe(200);
    const activeToken = extractCookieValue(
      loginAfterChange.headers['set-cookie'],
      authConfig.cookieName,
    );
    const activeAccessToken = loginAfterChange.body.accessToken as string;

    capturedNotifications = [];
    await request(app).post('/api/v1/auth/forgot-password').send({
      email: 'customer@example.com',
    });
    const pendingResetToken = extractTokenFromUrl(capturedNotifications[0]?.body.payload.resetUrl);

    await repository.lockUserAccountAndRevokeSessions(userId, new Date());

    const lockedTokens = repository.getRefreshTokensForUser(userId);
    expect(lockedTokens.some((t) => t.revokedReason === 'account_locked')).toBe(true);

    const lockedLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'customer@example.com',
      password: 'UpdatedPassword123!',
    });
    expect(lockedLogin.status).toBe(401);
    expect(lockedLogin.body.error.code).toBe('AUTH_ACCOUNT_LOCKED');

    const lockedRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${activeToken}`);
    expect(lockedRefresh.status).toBe(401);
    expect(lockedRefresh.body.error.code).toBe('AUTH_ACCOUNT_LOCKED');

    const lockedMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${activeAccessToken}`);
    expect(lockedMe.status).toBe(401);
    expect(lockedMe.body.error.code).toBe('AUTH_ACCOUNT_LOCKED');

    const lockedPatchMe = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${activeAccessToken}`)
      .send({ fullName: 'Locked User' });
    expect(lockedPatchMe.status).toBe(401);
    expect(lockedPatchMe.body.error.code).toBe('AUTH_ACCOUNT_LOCKED');

    const lockedChangePass = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${activeAccessToken}`)
      .send({
        currentPassword: 'UpdatedPassword123!',
        newPassword: 'AnotherPassword123!',
      });
    expect(lockedChangePass.status).toBe(401);
    expect(lockedChangePass.body.error.code).toBe('AUTH_ACCOUNT_LOCKED');

    capturedNotifications = [];
    const lockedForgot = await request(app).post('/api/v1/auth/forgot-password').send({
      email: 'customer@example.com',
    });
    expect(lockedForgot.status).toBe(200);
    expect(capturedNotifications).toHaveLength(0);

    const lockedReset = await request(app).post('/api/v1/auth/reset-password').send({
      token: pendingResetToken,
      newPassword: 'AnotherPassword123!',
    });
    expect(lockedReset.status).toBe(400);
    expect(lockedReset.body.error.code).toBe('AUTH_INVALID_RESET_TOKEN');
  });

  it('rejects expired verification, password-reset, and refresh tokens when clock advances past TTL', async () => {
    let currentTime = new Date('2026-12-10T10:00:00Z');
    const { app, authConfig } = buildTestContext({
      now: () => currentTime,
    });

    // 1. Expired verification token (> 24h)
    await request(app).post('/api/v1/auth/register').send({
      email: 'expiry@example.com',
      password: 'ExpiryPassword123!',
      fullName: 'Expiry User',
    });
    const expiredVerifyToken = extractTokenFromUrl(
      capturedNotifications.at(-1)?.body.payload.verificationUrl,
    );

    currentTime = new Date(currentTime.getTime() + 25 * 60 * 60 * 1000);
    const expiredVerifyRes = await request(app).post('/api/v1/auth/verify-email').send({
      token: expiredVerifyToken,
    });
    expect(expiredVerifyRes.status).toBe(400);
    expect(expiredVerifyRes.body.error.code).toBe('AUTH_INVALID_VERIFICATION_TOKEN');

    // 2. Register & verify a fresh user, then expire reset-password (> 60m) and refresh (> 7d)
    await registerAndVerifyCustomer(app, 'expiry-active@example.com', 'ExpiryPassword123!');

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'expiry-active@example.com',
      password: 'ExpiryPassword123!',
    });
    expect(loginRes.status).toBe(200);
    const refreshCookie = extractCookieValue(loginRes.headers['set-cookie'], authConfig.cookieName);

    capturedNotifications = [];
    await request(app).post('/api/v1/auth/forgot-password').send({
      email: 'expiry-active@example.com',
    });
    const resetToken = extractTokenFromUrl(capturedNotifications[0]?.body.payload.resetUrl);

    currentTime = new Date(currentTime.getTime() + 61 * 60 * 1000);
    const expiredResetRes = await request(app).post('/api/v1/auth/reset-password').send({
      token: resetToken,
      newPassword: 'NewExpiryPassword123!',
    });
    expect(expiredResetRes.status).toBe(400);
    expect(expiredResetRes.body.error.code).toBe('AUTH_INVALID_RESET_TOKEN');

    currentTime = new Date(currentTime.getTime() + 8 * 24 * 60 * 60 * 1000);
    const expiredRefreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${refreshCookie}`);
    expect(expiredRefreshRes.status).toBe(401);
    expect(expiredRefreshRes.body.error.code).toBe('AUTH_INVALID_TOKEN');
    expect(
      findSetCookieHeader(expiredRefreshRes.headers['set-cookie'], authConfig.cookieName),
    ).toContain('Expires=Thu, 01 Jan 1970');
  });

  it('preserves refresh cookie on transient 5xx DB errors and fails closed when password update returns false', async () => {
    const { app, authConfig, repository } = buildTestContext();
    await registerAndVerifyCustomer(app);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'customer@example.com',
      password: 'CinemaPassword123!',
    });
    const accessToken = loginRes.body.accessToken as string;
    const refreshCookie = extractCookieValue(loginRes.headers['set-cookie'], authConfig.cookieName);

    // Transient DB error during /refresh -> 500 without clearing cookie
    const originalFindByHash = repository.refreshTokenStore.findByTokenHash;
    repository.refreshTokenStore.findByTokenHash = async () => {
      throw new Error('ECONNRESET database connection lost');
    };

    const transientErrRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${refreshCookie}`);
    expect(transientErrRes.status).toBe(500);
    expect(transientErrRes.body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(transientErrRes.headers['set-cookie']).toBeUndefined();

    repository.refreshTokenStore.findByTokenHash = originalFindByHash;

    // Concurrent lock between findUserById and updatePasswordAndRevokeSessions -> 401
    const originalUpdatePassword = repository.updatePasswordAndRevokeSessions;
    repository.updatePasswordAndRevokeSessions = async () => false;

    const raceChangeRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        currentPassword: 'CinemaPassword123!',
        newPassword: 'UpdatedPassword123!',
      });
    expect(raceChangeRes.status).toBe(401);
    expect(raceChangeRes.body.error.code).toBe('AUTH_ACCOUNT_LOCKED');

    repository.updatePasswordAndRevokeSessions = originalUpdatePassword;
  });

  it('enforces route-level rate limits on /auth/login and /auth/forgot-password (429)', async () => {
    const { app } = buildTestContext({
      rateLimits: {
        login: { windowMs: 60_000, max: 2 },
        forgotPassword: { windowMs: 60_000, max: 2 },
      },
    });

    for (let i = 0; i < 2; i += 1) {
      const res = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@example.com',
        password: 'wrong',
      });
      expect(res.status).toBe(401);
    }

    const limitedLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'customer@example.com',
      password: 'wrong',
    });
    expect(limitedLogin.status).toBe(429);
    expect(limitedLogin.headers['cache-control']).toBe('no-store');
    expect(limitedLogin.body.error.code).toBe('RATE_LIMIT_EXCEEDED');

    for (let i = 0; i < 2; i += 1) {
      const res = await request(app).post('/api/v1/auth/forgot-password').send({
        email: 'customer@example.com',
      });
      expect(res.status).toBe(200);
    }

    const limitedForgot = await request(app).post('/api/v1/auth/forgot-password').send({
      email: 'customer@example.com',
    });
    expect(limitedForgot.status).toBe(429);
    expect(limitedForgot.headers['cache-control']).toBe('no-store');
    expect(limitedForgot.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('defaults /auth/login rate limit to 10 and ignores AUTH_LOGIN_RATE_LIMIT_MAX outside test env', async () => {
    const scenarios = [
      {
        label: 'default test env',
        envOverrides: { NODE_ENV: 'test' },
      },
      {
        label: 'development env with override=60',
        envOverrides: { NODE_ENV: 'development', AUTH_LOGIN_RATE_LIMIT_MAX: '60' },
      },
      {
        label: 'production env with override=60',
        envOverrides: { NODE_ENV: 'production', AUTH_LOGIN_RATE_LIMIT_MAX: '60' },
      },
      {
        label: 'production env even if direct ApiEnv bypasses parseApiEnv',
        envOverrides: { NODE_ENV: 'production' },
        directEnvPatch: { authLoginRateLimitMax: 60 },
      },
    ];

    for (const scenario of scenarios) {
      const { app } = buildTestContext({
        envOverrides: scenario.envOverrides,
        directEnvPatch: scenario.directEnvPatch,
      });

      for (let i = 0; i < 10; i += 1) {
        const res = await request(app).post('/api/v1/auth/login').send({
          email: 'customer@example.com',
          password: 'wrong',
        });
        expect(res.status, `${scenario.label} request ${i + 1}`).toBe(401);
      }

      const limited = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@example.com',
        password: 'wrong',
      });
      expect(limited.status, `${scenario.label} request 11`).toBe(429);
      expect(limited.headers['cache-control']).toBe('no-store');
      expect(limited.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    }
  });

  it('honors AUTH_LOGIN_RATE_LIMIT_MAX on /auth/login when NODE_ENV is test', async () => {
    const { app } = buildTestContext({
      envOverrides: {
        NODE_ENV: 'test',
        AUTH_LOGIN_RATE_LIMIT_MAX: '12',
      },
    });

    for (let i = 0; i < 12; i += 1) {
      const res = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@example.com',
        password: 'wrong',
      });
      expect(res.status, `request ${i + 1}`).toBe(401);
    }

    const limited = await request(app).post('/api/v1/auth/login').send({
      email: 'customer@example.com',
      password: 'wrong',
    });
    expect(limited.status).toBe(429);
    expect(limited.headers['cache-control']).toBe('no-store');
    expect(limited.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});
