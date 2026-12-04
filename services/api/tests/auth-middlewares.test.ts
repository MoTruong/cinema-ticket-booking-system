import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import {
  loadAuthConfig,
  signAccessToken,
  type AuthConfig,
  type AuthPrincipal,
} from '../src/auth/index.js';
import {
  authorize,
  createAuthenticateMiddleware,
  createVerifyCookieOriginMiddleware,
  scopeToCinema,
} from '../src/middlewares/index.js';

const TEST_SECRET = '0123456789abcdef0123456789abcdef-cinema-secret';
const CINEMA_HCM = '11111111-1111-4111-8111-111111111101';
const CINEMA_HN = '11111111-1111-4111-8111-111111111102';

function makeAuthConfig(): AuthConfig {
  return loadAuthConfig({
    NODE_ENV: 'test',
    JWT_SECRET: TEST_SECRET,
    JWT_ISSUER: 'cinema-ticket-booking-system',
    JWT_AUDIENCE: 'cinema-ticket-booking-web',
    CORS_ORIGIN: 'http://localhost:5173,https://cinema.example.com',
  });
}

function createMockReq(overrides: Partial<Request> = {}): Request {
  return {
    headers: {},
    params: {},
    query: {},
    body: {},
    ...overrides,
  } as Request;
}

interface MockResponseState {
  statusCode: number | null;
  body: unknown;
  headers: Record<string, string>;
}

function createMockRes(): { res: Response; state: MockResponseState } {
  const state: MockResponseState = {
    statusCode: null,
    body: null,
    headers: {},
  };

  const res = {
    setHeader(name: string, value: string) {
      state.headers[name.toLowerCase()] = value;
      return res;
    },
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      state.body = payload;
      return res;
    },
  } as unknown as Response;

  return { res, state };
}

function makePrincipal(overrides: Partial<AuthPrincipal> = {}): AuthPrincipal {
  return {
    userId: '33333333-3333-4333-8333-333333333302',
    role: 'manager',
    cinemaId: CINEMA_HCM,
    tokenId: 'token-id-1',
    expiresAt: new Date(Date.now() + 900_000),
    ...overrides,
  };
}

describe('@ctbs/api auth & RBAC middlewares', () => {
  it('createAuthenticateMiddleware sets req.auth and Cache-Control: no-store for valid Bearer token', async () => {
    const config = makeAuthConfig();
    const signed = await signAccessToken(
      { userId: '33333333-3333-4333-8333-333333333304', role: 'customer', cinemaId: null },
      config,
    );

    const middleware = createAuthenticateMiddleware(config);
    const req = createMockReq({
      headers: { authorization: `Bearer ${signed.token}` },
    });
    const { res, state } = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.auth?.userId).toBe('33333333-3333-4333-8333-333333333304');
    expect(req.auth?.role).toBe('customer');
    expect(state.headers['cache-control']).toBe('no-store');
  });

  it('createAuthenticateMiddleware returns 401 AUTH_MISSING_TOKEN when Authorization header is absent', async () => {
    const config = makeAuthConfig();
    const middleware = createAuthenticateMiddleware(config);

    const missingReq = createMockReq();
    const missingMock = createMockRes();
    const next = vi.fn() as unknown as NextFunction;
    await middleware(missingReq, missingMock.res, next);

    expect(next).not.toHaveBeenCalled();
    expect(missingMock.state.statusCode).toBe(401);
    expect(missingMock.state.headers['cache-control']).toBe('no-store');
    expect(missingMock.state.body).toEqual({
      error: { code: 'AUTH_MISSING_TOKEN', message: 'Authentication required' },
    });
  });

  it('createAuthenticateMiddleware returns 401 AUTH_INVALID_TOKEN when Bearer token is malformed or invalid', async () => {
    const config = makeAuthConfig();
    const middleware = createAuthenticateMiddleware(config);

    const badReq = createMockReq({ headers: { authorization: 'Bearer invalid.jwt.token' } });
    const badMock = createMockRes();
    const next = vi.fn() as unknown as NextFunction;
    await middleware(badReq, badMock.res, next);

    expect(next).not.toHaveBeenCalled();
    expect(badMock.state.statusCode).toBe(401);
    expect(badMock.state.headers['cache-control']).toBe('no-store');
    expect(badMock.state.body).toEqual({
      error: { code: 'AUTH_INVALID_TOKEN', message: 'Invalid access token' },
    });
  });

  it('createAuthenticateMiddleware with optional=true allows guest requests without header, but rejects invalid tokens', async () => {
    const config = makeAuthConfig();
    const middleware = createAuthenticateMiddleware(config, { optional: true });

    const guestReq = createMockReq();
    const guestMock = createMockRes();
    const next1 = vi.fn() as unknown as NextFunction;
    await middleware(guestReq, guestMock.res, next1);

    expect(next1).toHaveBeenCalledTimes(1);
    expect(guestReq.auth).toBeUndefined();

    const invalidReq = createMockReq({ headers: { authorization: 'Bearer bad.token' } });
    const invalidMock = createMockRes();
    const next2 = vi.fn() as unknown as NextFunction;
    await middleware(invalidReq, invalidMock.res, next2);

    expect(next2).not.toHaveBeenCalled();
    expect(invalidMock.state.statusCode).toBe(401);
  });

  it('authorize throws when initialized without roles and enforces 401/403/next', () => {
    expect(() => authorize()).toThrow(/at least one allowed role/);

    const guard = authorize('manager', 'admin');

    const unauthReq = createMockReq();
    const unauthMock = createMockRes();
    const next1 = vi.fn() as unknown as NextFunction;
    guard(unauthReq, unauthMock.res, next1);
    expect(next1).not.toHaveBeenCalled();
    expect(unauthMock.state.statusCode).toBe(401);

    const customerReq = createMockReq({
      auth: makePrincipal({ role: 'customer', cinemaId: null }),
    });
    const customerMock = createMockRes();
    const next2 = vi.fn() as unknown as NextFunction;
    guard(customerReq, customerMock.res, next2);
    expect(next2).not.toHaveBeenCalled();
    expect(customerMock.state.statusCode).toBe(403);
    expect(customerMock.state.body).toMatchObject({
      error: { code: 'AUTH_FORBIDDEN_ROLE' },
    });

    const managerReq = createMockReq({ auth: makePrincipal({ role: 'manager' }) });
    const managerMock = createMockRes();
    const next3 = vi.fn() as unknown as NextFunction;
    guard(managerReq, managerMock.res, next3);
    expect(next3).toHaveBeenCalledTimes(1);
  });

  it('scopeToCinema allows admin across any cinema and sets req.scopedCinemaId', async () => {
    const middleware = scopeToCinema();
    const req = createMockReq({
      auth: makePrincipal({ role: 'admin', cinemaId: null }),
      params: { cinemaId: CINEMA_HN },
    });
    const { res } = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.scopedCinemaId).toBe(CINEMA_HN);
  });

  it('scopeToCinema allows manager/staff when target cinemaId matches assigned cinemaId', async () => {
    const middleware = scopeToCinema();
    const req = createMockReq({
      auth: makePrincipal({ role: 'staff', cinemaId: CINEMA_HCM }),
      params: { cinemaId: CINEMA_HCM },
    });
    const { res } = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.scopedCinemaId).toBe(CINEMA_HCM);
  });

  it('scopeToCinema denies cross-cinema access via params, query, body, or async resolver with 403', async () => {
    const middleware = scopeToCinema();

    for (const partialReq of [
      { params: { cinemaId: CINEMA_HN } },
      { query: { cinemaId: CINEMA_HN } },
      { body: { cinemaId: CINEMA_HN } },
    ]) {
      const req = createMockReq({
        auth: makePrincipal({ role: 'manager', cinemaId: CINEMA_HCM }),
        ...partialReq,
      });
      const { res, state } = createMockRes();
      const next = vi.fn() as unknown as NextFunction;

      await middleware(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(state.statusCode).toBe(403);
      expect(state.body).toMatchObject({ error: { code: 'AUTH_CINEMA_SCOPE_FORBIDDEN' } });
    }

    const resolverMiddleware = scopeToCinema({
      resolveCinemaId: async () => CINEMA_HN,
    });
    const resolvedReq = createMockReq({
      auth: makePrincipal({ role: 'staff', cinemaId: CINEMA_HCM }),
    });
    const resolvedMock = createMockRes();
    const nextResolved = vi.fn() as unknown as NextFunction;

    await resolverMiddleware(resolvedReq, resolvedMock.res, nextResolved);
    expect(nextResolved).not.toHaveBeenCalled();
    expect(resolvedMock.state.statusCode).toBe(403);
    expect(resolvedMock.state.body).toMatchObject({
      error: { code: 'AUTH_CINEMA_SCOPE_FORBIDDEN' },
    });
  });

  it('scopeToCinema rejects conflicting cinemaId values across request inputs', async () => {
    const middleware = scopeToCinema();
    const req = createMockReq({
      auth: makePrincipal({ role: 'manager', cinemaId: CINEMA_HCM }),
      params: { cinemaId: CINEMA_HCM },
      body: { cinemaId: CINEMA_HN },
    });
    const { res, state } = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(state.statusCode).toBe(403);
    expect(state.body).toMatchObject({ error: { code: 'AUTH_CINEMA_SCOPE_FORBIDDEN' } });
  });

  it('scopeToCinema injects req.scopedCinemaId on list routes when no target cinemaId is supplied', async () => {
    const listMiddleware = scopeToCinema();
    const listReq = createMockReq({
      auth: makePrincipal({ role: 'manager', cinemaId: CINEMA_HCM }),
    });
    const listMock = createMockRes();
    const nextList = vi.fn() as unknown as NextFunction;

    await listMiddleware(listReq, listMock.res, nextList);
    expect(nextList).toHaveBeenCalledTimes(1);
    expect(listReq.scopedCinemaId).toBe(CINEMA_HCM);
  });

  it('scopeToCinema returns 403 AUTH_CINEMA_SCOPE_REQUIRED when requireTargetForScopedRoles is true and cinemaId is omitted', async () => {
    const strictMiddleware = scopeToCinema({ requireTargetForScopedRoles: true });
    const strictReq = createMockReq({
      auth: makePrincipal({ role: 'manager', cinemaId: CINEMA_HCM }),
    });
    const strictMock = createMockRes();
    const nextStrict = vi.fn() as unknown as NextFunction;

    await strictMiddleware(strictReq, strictMock.res, nextStrict);
    expect(nextStrict).not.toHaveBeenCalled();
    expect(strictMock.state.statusCode).toBe(403);
    expect(strictMock.state.body).toMatchObject({
      error: { code: 'AUTH_CINEMA_SCOPE_REQUIRED' },
    });
  });

  it('scopeToCinema fails closed with 403 when invoked for customer role', async () => {
    const middleware = scopeToCinema();
    const req = createMockReq({
      auth: makePrincipal({ role: 'customer', cinemaId: null }),
      params: { cinemaId: CINEMA_HCM },
    });
    const { res, state } = createMockRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(state.statusCode).toBe(403);
    expect(state.body).toMatchObject({ error: { code: 'AUTH_FORBIDDEN_ROLE' } });
  });

  it('createVerifyCookieOriginMiddleware allows configured Origin and rejects missing/untrusted Origin with 403', () => {
    const config = makeAuthConfig();
    const middleware = createVerifyCookieOriginMiddleware(config.allowedOrigins);

    const allowedReq = createMockReq({
      headers: { origin: 'https://cinema.example.com' },
    });
    const allowedMock = createMockRes();
    const next1 = vi.fn() as unknown as NextFunction;
    middleware(allowedReq, allowedMock.res, next1);
    expect(next1).toHaveBeenCalledTimes(1);

    for (const headers of [{}, { origin: 'https://evil.attacker.test' }]) {
      const blockedReq = createMockReq({ headers });
      const blockedMock = createMockRes();
      const nextBlocked = vi.fn() as unknown as NextFunction;
      middleware(blockedReq, blockedMock.res, nextBlocked);

      expect(nextBlocked).not.toHaveBeenCalled();
      expect(blockedMock.state.statusCode).toBe(403);
      expect(blockedMock.state.headers['cache-control']).toBe('no-store');
      expect(blockedMock.state.body).toMatchObject({
        error: { code: 'AUTH_CSRF_ORIGIN_FORBIDDEN' },
      });
    }
  });

  it('createVerifyCookieOriginMiddleware rejects non-http/https origins during initialization', () => {
    expect(() => createVerifyCookieOriginMiddleware(['ftp://cinema.example.com'])).toThrow(
      /requires http or https origins/,
    );
    expect(() => createVerifyCookieOriginMiddleware(['javascript:alert(1)'])).toThrow(
      /requires http or https origins/,
    );
  });
});
