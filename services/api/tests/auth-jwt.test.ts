import { randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  AuthError,
  buildClearRefreshCookieOptions,
  buildRefreshCookieOptions,
  extractBearerToken,
  generateRefreshToken,
  hashRefreshToken,
  loadAuthConfig,
  rotateRefreshToken,
  signAccessToken,
  verifyAccessToken,
  type AuthConfig,
  type RefreshRevokedReason,
  type RefreshTokenRecord,
  type RefreshTokenStore,
} from '../src/auth/index.js';

const TEST_SECRET = '0123456789abcdef0123456789abcdef-cinema-secret';
const TEST_CINEMA_HCM = '11111111-1111-4111-8111-111111111101';
const TEST_USER_ID = '33333333-3333-4333-8333-333333333302';

function makeTestConfig(overrides: Record<string, string | undefined> = {}): AuthConfig {
  return loadAuthConfig({
    NODE_ENV: 'test',
    JWT_SECRET: TEST_SECRET,
    JWT_ISSUER: 'cinema-ticket-booking-system',
    JWT_AUDIENCE: 'cinema-ticket-booking-web',
    CORS_ORIGIN: 'http://localhost:5173',
    ...overrides,
  });
}

function createInMemoryRefreshStore(initialRecords: RefreshTokenRecord[] = []): {
  store: RefreshTokenStore;
  records: Map<string, RefreshTokenRecord>;
  revokedFamilies: Array<{ familyId: string; reason: RefreshRevokedReason }>;
} {
  const records = new Map<string, RefreshTokenRecord>(
    initialRecords.map((record) => [record.id, { ...record }]),
  );
  const revokedFamilies: Array<{ familyId: string; reason: RefreshRevokedReason }> = [];

  const store: RefreshTokenStore = {
    async withTransaction(fn) {
      return fn(store);
    },
    async findByTokenHash(tokenHash) {
      for (const record of records.values()) {
        if (record.tokenHash === tokenHash) {
          return { ...record };
        }
      }
      return null;
    },
    async rotateToken(input) {
      const existing = records.get(input.previousTokenId);
      if (!existing || existing.revokedAt !== null) {
        return { status: 'already_revoked' };
      }

      const newTokenId = randomUUID();
      records.set(newTokenId, {
        id: newTokenId,
        userId: input.userId,
        familyId: input.familyId,
        tokenHash: input.newTokenHash,
        replacedByTokenId: null,
        expiresAt: input.expiresAt,
        revokedAt: null,
        revokedReason: null,
      });
      existing.revokedAt = new Date();
      existing.revokedReason = 'rotated';
      existing.replacedByTokenId = newTokenId;
      return { status: 'rotated', newTokenId };
    },
    async revokeFamily(familyId, reason) {
      revokedFamilies.push({ familyId, reason });
      const now = new Date();
      for (const record of records.values()) {
        if (record.familyId === familyId && record.revokedAt === null) {
          record.revokedAt = now;
          record.revokedReason = reason;
        }
      }
    },
    async revokeAllForUser(userId, reason) {
      const now = new Date();
      for (const record of records.values()) {
        if (record.userId === userId && record.revokedAt === null) {
          record.revokedAt = now;
          record.revokedReason = reason;
        }
      }
    },
  };

  return { store, records, revokedFamilies };
}

describe('@ctbs/api auth config, JWT 15m verification & refresh token rotation', () => {
  it('signs and verifies a valid HS256 15-minute access token with accurate AuthPrincipal', async () => {
    const config = makeTestConfig();
    const issuedAt = new Date('2026-12-03T12:00:00.000Z');
    const signed = await signAccessToken(
      { userId: TEST_USER_ID, role: 'manager', cinemaId: TEST_CINEMA_HCM },
      config,
      { now: issuedAt },
    );

    const principal = await verifyAccessToken(signed.token, config, {
      currentDate: new Date('2026-12-03T12:05:00.000Z'),
    });

    expect(principal.userId).toBe(TEST_USER_ID);
    expect(principal.role).toBe('manager');
    expect(principal.cinemaId).toBe(TEST_CINEMA_HCM);
    expect(principal.tokenId).toBe(signed.jti);
    expect((principal.expiresAt.getTime() - issuedAt.getTime()) / 1000).toBe(
      ACCESS_TOKEN_TTL_SECONDS,
    );
  });

  it('rejects JWT_SECRET shorter than 32 bytes without leaking the secret value', () => {
    const shortSecret = 'too-short-secret-value';
    let caughtError: unknown;
    try {
      loadAuthConfig({
        NODE_ENV: 'test',
        JWT_SECRET: shortSecret,
        JWT_ISSUER: 'cinema-ticket-booking-system',
        JWT_AUDIENCE: 'cinema-ticket-booking-web',
      });
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(Error);
    const message = (caughtError as Error).message;
    expect(message).toMatch(/at least 32 bytes/);
    expect(message).not.toContain(shortSecret);
  });

  it('rejects JWT_ACCESS_TTL_SECONDS > 900, CORS_ORIGIN=*, and AUTH_COOKIE_SECURE=false in production', () => {
    expect(() => makeTestConfig({ JWT_ACCESS_TTL_SECONDS: '901' })).toThrow(
      /must not exceed 900 seconds/,
    );

    expect(() => makeTestConfig({ CORS_ORIGIN: '*' })).toThrow(/wildcard "\*" is forbidden/);

    expect(() =>
      makeTestConfig({
        NODE_ENV: 'production',
        AUTH_COOKIE_SECURE: 'false',
      }),
    ).toThrow(/must be true in production/);
  });

  it('builds HttpOnly, Secure, SameSite=Strict refresh cookie options scoped to /api/v1/auth', () => {
    const prodConfig = makeTestConfig({
      NODE_ENV: 'production',
      AUTH_COOKIE_SECURE: 'true',
      REFRESH_TOKEN_TTL_DAYS: '7',
    });

    expect(buildRefreshCookieOptions(prodConfig)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/api/v1/auth',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    expect(buildClearRefreshCookieOptions(prodConfig)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/api/v1/auth',
    });
  });

  it('supports AUTH_COOKIE_SAME_SITE (strict/lax/none) and enforces Secure=true for none', () => {
    expect(makeTestConfig().cookieSameSite).toBe('strict');

    const laxConfig = makeTestConfig({ AUTH_COOKIE_SAME_SITE: 'lax' });
    expect(laxConfig.cookieSameSite).toBe('lax');
    expect(buildRefreshCookieOptions(laxConfig).sameSite).toBe('lax');
    expect(buildClearRefreshCookieOptions(laxConfig).sameSite).toBe('lax');

    const noneSecureConfig = makeTestConfig({
      NODE_ENV: 'production',
      AUTH_COOKIE_SECURE: 'true',
      AUTH_COOKIE_SAME_SITE: 'none',
    });
    expect(noneSecureConfig.cookieSameSite).toBe('none');
    expect(buildRefreshCookieOptions(noneSecureConfig).sameSite).toBe('none');
    expect(buildClearRefreshCookieOptions(noneSecureConfig).sameSite).toBe('none');

    expect(() =>
      makeTestConfig({
        NODE_ENV: 'development',
        AUTH_COOKIE_SECURE: 'false',
        AUTH_COOKIE_SAME_SITE: 'none',
      }),
    ).toThrow(/requires AUTH_COOKIE_SECURE=true/);

    expect(() => makeTestConfig({ AUTH_COOKIE_SAME_SITE: 'invalid' })).toThrow(
      /AUTH_COOKIE_SAME_SITE/,
    );
  });

  it('rejects unsigned alg=none JWT tokens with 401 AUTH_INVALID_TOKEN', async () => {
    const config = makeTestConfig();
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: TEST_USER_ID,
        role: 'admin',
        cinemaId: null,
        iss: config.jwtIssuer,
        aud: config.jwtAudience,
        jti: randomUUID(),
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 900,
      }),
    ).toString('base64url');
    const unsignedToken = `${header}.${payload}.`;

    await expect(verifyAccessToken(unsignedToken, config)).rejects.toMatchObject({
      statusCode: 401,
      code: 'AUTH_INVALID_TOKEN',
    });
  });

  it('rejects disallowed signing algorithm (HS512) with 401 AUTH_INVALID_TOKEN', async () => {
    const config = makeTestConfig();
    const nowSec = Math.floor(Date.now() / 1000);
    const hs512Token = await new SignJWT({ role: 'customer', cinemaId: null })
      .setProtectedHeader({ alg: 'HS512', typ: 'JWT' })
      .setIssuer(config.jwtIssuer)
      .setAudience(config.jwtAudience)
      .setSubject(TEST_USER_ID)
      .setJti(randomUUID())
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 900)
      .sign(config.jwtSecret);

    await expect(verifyAccessToken(hs512Token, config)).rejects.toMatchObject({
      statusCode: 401,
      code: 'AUTH_INVALID_TOKEN',
    });
  });

  it('rejects tampered JWT payload (escalated role) with 401 AUTH_INVALID_TOKEN', async () => {
    const config = makeTestConfig();
    const signed = await signAccessToken(
      { userId: TEST_USER_ID, role: 'customer', cinemaId: null },
      config,
    );

    const [headerB64, payloadB64, signatureB64] = signed.token.split('.');
    const decodedPayload = JSON.parse(
      Buffer.from(payloadB64 ?? '', 'base64url').toString('utf8'),
    ) as Record<string, unknown>;
    decodedPayload.role = 'admin';
    const tamperedPayloadB64 = Buffer.from(JSON.stringify(decodedPayload)).toString('base64url');
    const tamperedToken = `${headerB64}.${tamperedPayloadB64}.${signatureB64}`;

    await expect(verifyAccessToken(tamperedToken, config)).rejects.toMatchObject({
      statusCode: 401,
      code: 'AUTH_INVALID_TOKEN',
    });
  });

  it('rejects token signed with a different secret with 401 AUTH_INVALID_TOKEN', async () => {
    const issuerConfig = makeTestConfig();
    const verifierConfig = makeTestConfig({
      JWT_SECRET: 'another-completely-different-secret-at-least-32-bytes',
    });

    const signed = await signAccessToken(
      { userId: TEST_USER_ID, role: 'customer', cinemaId: null },
      issuerConfig,
    );

    await expect(verifyAccessToken(signed.token, verifierConfig)).rejects.toMatchObject({
      statusCode: 401,
      code: 'AUTH_INVALID_TOKEN',
    });
  });

  it('rejects expired access token with 401 AUTH_TOKEN_EXPIRED', async () => {
    const config = makeTestConfig();
    const issuedAt = new Date('2026-12-03T12:00:00.000Z');
    const signed = await signAccessToken(
      { userId: TEST_USER_ID, role: 'customer', cinemaId: null },
      config,
      { now: issuedAt },
    );

    const afterExpiry = new Date(issuedAt.getTime() + 901 * 1000);
    await expect(
      verifyAccessToken(signed.token, config, { currentDate: afterExpiry }),
    ).rejects.toMatchObject({
      statusCode: 401,
      code: 'AUTH_TOKEN_EXPIRED',
    });
  });

  it('rejects tokens with mismatched issuer or audience with 401 AUTH_INVALID_TOKEN', async () => {
    const config = makeTestConfig();
    const signed = await signAccessToken(
      { userId: TEST_USER_ID, role: 'admin', cinemaId: null },
      config,
    );

    const wrongIssConfig = makeTestConfig({ JWT_ISSUER: 'other-issuer' });
    const wrongAudConfig = makeTestConfig({ JWT_AUDIENCE: 'other-audience' });

    await expect(verifyAccessToken(signed.token, wrongIssConfig)).rejects.toMatchObject({
      statusCode: 401,
      code: 'AUTH_INVALID_TOKEN',
    });
    await expect(verifyAccessToken(signed.token, wrongAudConfig)).rejects.toMatchObject({
      statusCode: 401,
      code: 'AUTH_INVALID_TOKEN',
    });
  });

  it('rejects tokens violating role/cinemaId invariant (staff without cinemaId, customer with cinemaId)', async () => {
    const config = makeTestConfig();
    const nowSec = Math.floor(Date.now() / 1000);

    const staffWithoutCinema = await new SignJWT({ role: 'staff', cinemaId: null })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer(config.jwtIssuer)
      .setAudience(config.jwtAudience)
      .setSubject(TEST_USER_ID)
      .setJti(randomUUID())
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 900)
      .sign(config.jwtSecret);

    const customerWithCinema = await new SignJWT({
      role: 'customer',
      cinemaId: TEST_CINEMA_HCM,
    })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer(config.jwtIssuer)
      .setAudience(config.jwtAudience)
      .setSubject(TEST_USER_ID)
      .setJti(randomUUID())
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 900)
      .sign(config.jwtSecret);

    await expect(verifyAccessToken(staffWithoutCinema, config)).rejects.toMatchObject({
      statusCode: 401,
      code: 'AUTH_INVALID_TOKEN',
    });
    await expect(verifyAccessToken(customerWithCinema, config)).rejects.toMatchObject({
      statusCode: 401,
      code: 'AUTH_INVALID_TOKEN',
    });
  });

  it('rejects whitespace-only or empty string cinemaId claims instead of coercing to null', async () => {
    const config = makeTestConfig();
    const nowSec = Math.floor(Date.now() / 1000);

    const customerWhitespaceCinema = await new SignJWT({
      role: 'customer',
      cinemaId: '   ',
    })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer(config.jwtIssuer)
      .setAudience(config.jwtAudience)
      .setSubject(TEST_USER_ID)
      .setJti(randomUUID())
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 900)
      .sign(config.jwtSecret);

    const adminEmptyCinema = await new SignJWT({
      role: 'admin',
      cinemaId: '',
    })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer(config.jwtIssuer)
      .setAudience(config.jwtAudience)
      .setSubject(TEST_USER_ID)
      .setJti(randomUUID())
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + 900)
      .sign(config.jwtSecret);

    await expect(verifyAccessToken(customerWhitespaceCinema, config)).rejects.toMatchObject({
      statusCode: 401,
      code: 'AUTH_INVALID_TOKEN',
    });
    await expect(verifyAccessToken(adminEmptyCinema, config)).rejects.toMatchObject({
      statusCode: 401,
      code: 'AUTH_INVALID_TOKEN',
    });
  });

  it('extractBearerToken parses valid Bearer header and rejects malformed headers', () => {
    expect(extractBearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(extractBearerToken('  bearer   token-123  ')).toBe('token-123');
    expect(extractBearerToken(undefined)).toBeNull();
    expect(extractBearerToken('Basic dXNlcjpwYXNz')).toBeNull();
    expect(extractBearerToken('Bearer')).toBeNull();
    expect(extractBearerToken('Bearer part1 part2')).toBeNull();
  });

  it('generateRefreshToken produces high-entropy opaque token and 64-char SHA-256 hex digest', () => {
    const first = generateRefreshToken();
    const second = generateRefreshToken();

    expect(first.rawToken.length).toBeGreaterThanOrEqual(43);
    expect(first.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(first.tokenHash).toBe(hashRefreshToken(first.rawToken));
    expect(first.tokenHash).not.toBe(first.rawToken);
    expect(second.rawToken).not.toBe(first.rawToken);
  });

  it('rotateRefreshToken rotates valid tokens and revokes entire family on reuse detection', async () => {
    const familyId = randomUUID();
    const initial = generateRefreshToken();
    const now = new Date('2026-12-03T12:00:00.000Z');
    const expiredToken = generateRefreshToken();

    const { store, records, revokedFamilies } = createInMemoryRefreshStore([
      {
        id: 'token-1',
        userId: TEST_USER_ID,
        familyId,
        tokenHash: initial.tokenHash,
        replacedByTokenId: null,
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
        revokedAt: null,
        revokedReason: null,
      },
      {
        id: 'token-expired',
        userId: TEST_USER_ID,
        familyId: randomUUID(),
        tokenHash: expiredToken.tokenHash,
        replacedByTokenId: null,
        expiresAt: new Date(now.getTime() - 1000),
        revokedAt: null,
        revokedReason: null,
      },
    ]);

    await expect(
      rotateRefreshToken(expiredToken.rawToken, store, { ttlDays: 7, now }),
    ).rejects.toMatchObject({
      statusCode: 401,
      code: 'AUTH_INVALID_TOKEN',
    });

    const rotated = await rotateRefreshToken(initial.rawToken, store, {
      ttlDays: 7,
      now,
      userAgent: 'Vitest',
      ipAddress: '127.0.0.1',
    });

    expect(rotated.familyId).toBe(familyId);
    expect(rotated.rawToken).not.toBe(initial.rawToken);
    expect(records.get('token-1')?.revokedReason).toBe('rotated');
    expect(records.get('token-1')?.replacedByTokenId).toBe(rotated.tokenId);
    expect(records.get(rotated.tokenId)?.revokedAt).toBeNull();

    // Replay the already-rotated initial token -> triggers reuse detection & revokes the whole family
    let replayError: unknown;
    try {
      await rotateRefreshToken(initial.rawToken, store, {
        ttlDays: 7,
        now: new Date(now.getTime() + 10_000),
      });
    } catch (err) {
      replayError = err;
    }

    expect(replayError).toBeInstanceOf(AuthError);
    expect(replayError).toMatchObject({
      statusCode: 401,
      code: 'AUTH_REFRESH_REUSE_DETECTED',
    });
    expect(revokedFamilies).toEqual([{ familyId, reason: 'reuse_detected' }]);
    expect(records.get(rotated.tokenId)?.revokedReason).toBe('reuse_detected');
    expect(records.get(rotated.tokenId)?.revokedAt).not.toBeNull();
  });

  it('rotateRefreshToken handles concurrent TOCTOU replay by revoking the token family', async () => {
    const familyId = randomUUID();
    const initial = generateRefreshToken();
    const now = new Date('2026-12-03T12:00:00.000Z');
    const revokedFamilies: Array<{ familyId: string; reason: RefreshRevokedReason }> = [];
    let transactionInvoked = false;

    const raceStore: RefreshTokenStore = {
      async withTransaction(fn) {
        transactionInvoked = true;
        return fn(raceStore);
      },
      async findByTokenHash(tokenHash) {
        if (tokenHash !== initial.tokenHash) {
          return null;
        }
        return {
          id: 'token-race-1',
          userId: TEST_USER_ID,
          familyId,
          tokenHash: initial.tokenHash,
          replacedByTokenId: null,
          expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
          revokedAt: null,
          revokedReason: null,
        };
      },
      async rotateToken() {
        return { status: 'already_revoked' };
      },
      async revokeFamily(targetFamilyId, reason) {
        revokedFamilies.push({ familyId: targetFamilyId, reason });
      },
      async revokeAllForUser() {},
    };

    let raceError: unknown;
    try {
      await rotateRefreshToken(initial.rawToken, raceStore, { ttlDays: 7, now });
    } catch (err) {
      raceError = err;
    }

    expect(transactionInvoked).toBe(true);
    expect(raceError).toBeInstanceOf(AuthError);
    expect(raceError).toMatchObject({
      statusCode: 401,
      code: 'AUTH_REFRESH_REUSE_DETECTED',
    });
    expect(revokedFamilies).toEqual([{ familyId, reason: 'reuse_detected' }]);
  });
});
