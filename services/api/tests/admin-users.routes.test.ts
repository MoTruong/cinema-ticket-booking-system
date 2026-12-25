import { AdminUserSchema, PaginatedAdminUsersResponseSchema } from '@ctbs/shared';
import { decodeJwt } from 'jose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadAuthConfig, signAccessToken, type AuthConfig } from '../src/auth/index.js';
import { parseApiEnv } from '../src/config/env.js';
import { createLogger } from '../src/lib/logger.js';
import { createInMemoryAuthRepository } from './helpers/in-memory-auth-repository.js';

const ALLOWED_ORIGIN = 'http://localhost:5173';
const TEST_JWT_SECRET = '0123456789abcdef0123456789abcdef-admin-users-test';

const IDS = {
  admin: '10000000-0000-4000-8000-000000000001',
  customer: '10000000-0000-4000-8000-000000000002',
  staff: '10000000-0000-4000-8000-000000000003',
  manager: '10000000-0000-4000-8000-000000000004',
  cinemaA: '20000000-0000-4000-8000-000000000001',
  cinemaB: '20000000-0000-4000-8000-000000000002',
  unknownUuid: '99999999-9999-4999-8999-999999999999',
} as const;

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

function buildTestContext(nowFn?: () => Date) {
  const authConfig = loadAuthConfig({
    NODE_ENV: 'test',
    JWT_SECRET: TEST_JWT_SECRET,
    JWT_ISSUER: 'cinema-ticket-booking-system',
    JWT_AUDIENCE: 'cinema-ticket-booking-web',
    CORS_ORIGIN: ALLOWED_ORIGIN,
  });

  const repository = createInMemoryAuthRepository({
    cinemas: [
      { id: IDS.cinemaA, name: 'AURA Làng Đại Học' },
      { id: IDS.cinemaB, name: 'AURA Tân Phú' },
    ],
  });

  const now = nowFn ? nowFn() : new Date('2026-12-22T08:00:00.000Z');
  repository.seedUser({
    id: IDS.admin,
    email: 'admin@cinema.local',
    passwordHash: '$2b$04$seededadminhash',
    fullName: 'Quản Trị Viên',
    phone: '0901000001',
    role: 'admin',
    cinemaId: null,
    isEmailVerified: true,
    isActive: true,
    lockedAt: null,
    createdAt: now,
    updatedAt: now,
  });

  const app = createApp({
    env: parseApiEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: ALLOWED_ORIGIN,
      RATE_LIMIT_WINDOW_MS: '60000',
      RATE_LIMIT_MAX: '1000',
      TRUST_PROXY: 'false',
    }),
    logger: createLogger({ level: 'silent' }),
    authConfig,
    authRepository: repository,
    authBcryptRounds: 4,
    ...(nowFn ? { authClock: nowFn } : {}),
  });

  return { app, authConfig, repository };
}

async function issueRoleTokens(authConfig: AuthConfig) {
  const admin = await signAccessToken(
    { userId: IDS.admin, role: 'admin', cinemaId: null },
    authConfig,
  );
  const customer = await signAccessToken(
    { userId: IDS.customer, role: 'customer', cinemaId: null },
    authConfig,
  );
  const staff = await signAccessToken(
    { userId: IDS.staff, role: 'staff', cinemaId: IDS.cinemaA },
    authConfig,
  );
  const manager = await signAccessToken(
    { userId: IDS.manager, role: 'manager', cinemaId: IDS.cinemaA },
    authConfig,
  );
  const expired = await signAccessToken(
    { userId: IDS.admin, role: 'admin', cinemaId: null },
    authConfig,
    { now: new Date(Date.now() - 2 * 60 * 60 * 1000) },
  );

  return {
    admin: admin.token,
    customer: customer.token,
    staff: staff.token,
    manager: manager.token,
    expired: expired.token,
  };
}

describe('@ctbs/api Admin User Management routes (Supertest + RBAC + Session Revocation)', () => {
  it('enforces 401 and 403 RBAC with Cache-Control: no-store across all /api/v1/users endpoints', async () => {
    const { app, authConfig } = buildTestContext();
    const tokens = await issueRoleTokens(authConfig);

    const endpoints: Array<{
      method: 'get' | 'post' | 'patch';
      path: string;
      body?: Record<string, unknown>;
    }> = [
      { method: 'get', path: '/api/v1/users' },
      {
        method: 'post',
        path: '/api/v1/users',
        body: {
          email: 'new-staff@cinema.local',
          password: 'StaffPassword123!',
          fullName: 'New Staff',
          role: 'staff',
          cinemaId: IDS.cinemaA,
        },
      },
      { method: 'get', path: `/api/v1/users/${IDS.admin}` },
      {
        method: 'patch',
        path: `/api/v1/users/${IDS.customer}`,
        body: { isActive: false },
      },
    ];

    for (const endpoint of endpoints) {
      const missingRes = await request(app)[endpoint.method](endpoint.path).send(endpoint.body);
      expect(missingRes.status).toBe(401);
      expect(missingRes.body.error.code).toBe('AUTH_MISSING_TOKEN');
      expect(missingRes.headers['cache-control']).toBe('no-store');

      const malformedRes = await request(app)
        [endpoint.method](endpoint.path)
        .set('Authorization', 'Bearer bad-jwt')
        .send(endpoint.body);
      expect(malformedRes.status).toBe(401);
      expect(malformedRes.body.error.code).toBe('AUTH_INVALID_TOKEN');
      expect(malformedRes.headers['cache-control']).toBe('no-store');

      const expiredRes = await request(app)
        [endpoint.method](endpoint.path)
        .set('Authorization', `Bearer ${tokens.expired}`)
        .send(endpoint.body);
      expect(expiredRes.status).toBe(401);
      expect(expiredRes.body.error.code).toBe('AUTH_TOKEN_EXPIRED');
      expect(expiredRes.headers['cache-control']).toBe('no-store');

      for (const forbiddenToken of [tokens.customer, tokens.staff, tokens.manager]) {
        const forbiddenRes = await request(app)
          [endpoint.method](endpoint.path)
          .set('Authorization', `Bearer ${forbiddenToken}`)
          .send(endpoint.body);
        expect(forbiddenRes.status).toBe(403);
        expect(forbiddenRes.body.error.code).toBe('AUTH_FORBIDDEN_ROLE');
        expect(forbiddenRes.headers['cache-control']).toBe('no-store');
      }
    }
  });

  it('creates staff, switches cinema, refreshes into updated cinemaId JWT, locks & revokes sessions, then unlocks', async () => {
    let clockMs = Date.parse('2026-12-22T08:00:00.000Z');
    const { app, authConfig, repository } = buildTestContext(() => new Date(clockMs));
    const tokens = await issueRoleTokens(authConfig);

    // 1. Admin creates staff at cinemaA
    const createRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        email: 'Staff.Ops@Cinema.Local',
        password: 'StaffPassword123!',
        fullName: 'Trần Thị Nhân Viên',
        phone: '0901234567',
        role: 'staff',
        cinemaId: IDS.cinemaA,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.headers['cache-control']).toBe('no-store');
    const createdStaff = AdminUserSchema.parse(createRes.body);
    expect(createdStaff.email).toBe('staff.ops@cinema.local');
    expect(createdStaff.role).toBe('staff');
    expect(createdStaff.cinemaId).toBe(IDS.cinemaA);
    expect(createdStaff.cinemaName).toBe('AURA Làng Đại Học');
    expect(createdStaff.isActive).toBe(true);
    expect(createdStaff.lockedAt).toBeNull();
    expect(JSON.stringify(createRes.body)).not.toContain('passwordHash');

    // 2. Staff signs in and gets JWT with cinemaA
    clockMs = Date.now();
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'staff.ops@cinema.local',
      password: 'StaffPassword123!',
    });
    expect(loginRes.status).toBe(200);
    const initialClaims = decodeJwt(loginRes.body.accessToken as string);
    expect(initialClaims.role).toBe('staff');
    expect(initialClaims.cinemaId).toBe(IDS.cinemaA);
    const firstRefreshCookie = extractCookieValue(
      loginRes.headers['set-cookie'],
      authConfig.cookieName,
    );

    // 3. Admin reassigns staff to cinemaB
    const switchCinemaRes = await request(app)
      .patch(`/api/v1/users/${createdStaff.id}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ cinemaId: IDS.cinemaB });
    expect(switchCinemaRes.status).toBe(200);
    expect(switchCinemaRes.headers['cache-control']).toBe('no-store');
    const updatedStaff = AdminUserSchema.parse(switchCinemaRes.body);
    expect(updatedStaff.cinemaId).toBe(IDS.cinemaB);
    expect(updatedStaff.cinemaName).toBe('AURA Tân Phú');

    // 4. Staff refreshes session -> newly minted access token carries cinemaB
    const refreshAfterSwitch = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${firstRefreshCookie}`);
    expect(refreshAfterSwitch.status).toBe(200);
    const refreshedClaims = decodeJwt(refreshAfterSwitch.body.accessToken as string);
    expect(refreshedClaims.cinemaId).toBe(IDS.cinemaB);
    const activeRefreshCookie = extractCookieValue(
      refreshAfterSwitch.headers['set-cookie'],
      authConfig.cookieName,
    );

    // 5. Admin locks staff account -> revokes active refresh tokens with account_locked
    const lockRes = await request(app)
      .patch(`/api/v1/users/${createdStaff.id}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ isActive: false });
    expect(lockRes.status).toBe(200);
    const lockedStaff = AdminUserSchema.parse(lockRes.body);
    expect(lockedStaff.isActive).toBe(false);
    expect(lockedStaff.lockedAt).not.toBeNull();

    const storedTokens = repository.getRefreshTokensForUser(createdStaff.id);
    expect(storedTokens.length).toBeGreaterThanOrEqual(2);
    expect(storedTokens.every((token) => token.revokedAt !== null)).toBe(true);
    expect(storedTokens.some((token) => token.revokedReason === 'account_locked')).toBe(true);

    // 6. Locked staff cannot refresh, sign in, or access profile
    const refreshAfterLock = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${activeRefreshCookie}`);
    expect(refreshAfterLock.status).toBe(401);
    expect(refreshAfterLock.body.error.code).toBe('AUTH_ACCOUNT_LOCKED');

    const loginAfterLock = await request(app).post('/api/v1/auth/login').send({
      email: 'staff.ops@cinema.local',
      password: 'StaffPassword123!',
    });
    expect(loginAfterLock.status).toBe(401);
    expect(loginAfterLock.body.error.code).toBe('AUTH_ACCOUNT_LOCKED');

    const meAfterLock = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${refreshAfterSwitch.body.accessToken as string}`);
    expect(meAfterLock.status).toBe(401);
    expect(meAfterLock.body.error.code).toBe('AUTH_ACCOUNT_LOCKED');

    // 7. Admin unlocks staff -> old revoked cookie remains unusable, fresh login succeeds
    const unlockRes = await request(app)
      .patch(`/api/v1/users/${createdStaff.id}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ isActive: true });
    expect(unlockRes.status).toBe(200);
    expect(AdminUserSchema.parse(unlockRes.body).lockedAt).toBeNull();

    const staleRefreshAfterUnlock = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${activeRefreshCookie}`);
    expect(staleRefreshAfterUnlock.status).toBe(401);

    const freshLoginAfterUnlock = await request(app).post('/api/v1/auth/login').send({
      email: 'staff.ops@cinema.local',
      password: 'StaffPassword123!',
    });
    expect(freshLoginAfterUnlock.status).toBe(200);
  });

  it('rejects missing/invalid cinema assignments, unknown ids, conflicts, and admin self-lock/demotion', async () => {
    const { app, authConfig } = buildTestContext();
    const tokens = await issueRoleTokens(authConfig);

    // Staff/manager missing cinemaId -> 400
    const staffMissingCinema = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        email: 'no-cinema-staff@cinema.local',
        password: 'Password123!',
        fullName: 'Missing Cinema Staff',
        role: 'staff',
      });
    expect(staffMissingCinema.status).toBe(400);
    expect(staffMissingCinema.body.error.code).toBe('VALIDATION_ERROR');

    const managerNullCinema = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        email: 'no-cinema-manager@cinema.local',
        password: 'Password123!',
        fullName: 'Missing Cinema Manager',
        role: 'manager',
        cinemaId: null,
      });
    expect(managerNullCinema.status).toBe(400);

    // Customer/admin with non-null cinemaId -> 400
    const customerWithCinema = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        email: 'cust-cinema@cinema.local',
        password: 'Password123!',
        fullName: 'Customer Cinema',
        role: 'customer',
        cinemaId: IDS.cinemaA,
      });
    expect(customerWithCinema.status).toBe(400);

    // Unknown cinemaId -> 404
    const unknownCinema = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        email: 'unknown-cinema-staff@cinema.local',
        password: 'Password123!',
        fullName: 'Unknown Cinema Staff',
        role: 'staff',
        cinemaId: IDS.unknownUuid,
      });
    expect(unknownCinema.status).toBe(404);
    expect(unknownCinema.body.error.code).toBe('CINEMA_NOT_FOUND');

    // Duplicate email (case-insensitive) -> 409
    const dupEmail = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        email: 'ADMIN@CINEMA.LOCAL',
        password: 'Password123!',
        fullName: 'Duplicate Admin',
        role: 'admin',
      });
    expect(dupEmail.status).toBe(409);
    expect(dupEmail.body.error.code).toBe('EMAIL_ALREADY_EXISTS');

    // Create a customer to test promotion/demotion rules
    const customerRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        email: 'member@cinema.local',
        password: 'Password123!',
        fullName: 'Customer Member',
        role: 'customer',
      });
    expect(customerRes.status).toBe(201);
    const memberId = customerRes.body.id as string;

    // Promoting customer -> manager without cinemaId -> 400
    const promoteWithoutCinema = await request(app)
      .patch(`/api/v1/users/${memberId}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ role: 'manager' });
    expect(promoteWithoutCinema.status).toBe(400);
    expect(promoteWithoutCinema.body.error.code).toBe('VALIDATION_ERROR');

    // Promoting customer -> manager with unknown cinema -> 404
    const promoteUnknownCinema = await request(app)
      .patch(`/api/v1/users/${memberId}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ role: 'manager', cinemaId: IDS.unknownUuid });
    expect(promoteUnknownCinema.status).toBe(404);
    expect(promoteUnknownCinema.body.error.code).toBe('CINEMA_NOT_FOUND');

    // Promoting customer -> manager with valid cinemaA -> 200
    const promoted = await request(app)
      .patch(`/api/v1/users/${memberId}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ role: 'manager', cinemaId: IDS.cinemaA });
    expect(promoted.status).toBe(200);
    expect(promoted.body.role).toBe('manager');
    expect(promoted.body.cinemaId).toBe(IDS.cinemaA);

    // Demoting manager -> customer auto-clears cinemaId -> 200
    const demoted = await request(app)
      .patch(`/api/v1/users/${memberId}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ role: 'customer' });
    expect(demoted.status).toBe(200);
    expect(demoted.body.role).toBe('customer');
    expect(demoted.body.cinemaId).toBeNull();
    expect(demoted.body.cinemaName).toBeNull();

    // Empty PATCH, bad UUID, unknown user -> 400/404
    const emptyPatch = await request(app)
      .patch(`/api/v1/users/${memberId}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({});
    expect(emptyPatch.status).toBe(400);

    const badParamGet = await request(app)
      .get('/api/v1/users/not-a-uuid')
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(badParamGet.status).toBe(400);

    const unknownGet = await request(app)
      .get(`/api/v1/users/${IDS.unknownUuid}`)
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(unknownGet.status).toBe(404);
    expect(unknownGet.body.error.code).toBe('USER_NOT_FOUND');

    const unknownPatch = await request(app)
      .patch(`/api/v1/users/${IDS.unknownUuid}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ fullName: 'Nobody' });
    expect(unknownPatch.status).toBe(404);

    // Admin self-lock and self-demote -> 409
    const selfLock = await request(app)
      .patch(`/api/v1/users/${IDS.admin}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ isActive: false });
    expect(selfLock.status).toBe(409);
    expect(selfLock.body.error.code).toBe('ADMIN_SELF_LOCK_FORBIDDEN');

    const selfDemote = await request(app)
      .patch(`/api/v1/users/${IDS.admin}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ role: 'manager', cinemaId: IDS.cinemaA });
    expect(selfDemote.status).toBe(409);
    expect(selfDemote.body.error.code).toBe('ADMIN_SELF_DEMOTE_FORBIDDEN');
  });

  it('lists and gets users with filters, search, whitelisted sorting, and pagination bounds', async () => {
    let clockMs = Date.parse('2026-12-22T08:00:00.000Z');
    const { app, authConfig } = buildTestContext(() => {
      clockMs += 1000;
      return new Date(clockMs);
    });
    const tokens = await issueRoleTokens(authConfig);

    const seedRequests = [
      {
        email: 'alpha.manager@cinema.local',
        password: 'Password123!',
        fullName: 'Alpha Manager',
        phone: '0901112223',
        role: 'manager',
        cinemaId: IDS.cinemaA,
      },
      {
        email: 'beta.staff@cinema.local',
        password: 'Password123!',
        fullName: 'Beta Staff',
        phone: '0904445556',
        role: 'staff',
        cinemaId: IDS.cinemaB,
        isActive: false,
      },
      {
        email: 'gamma.customer@cinema.local',
        password: 'Password123!',
        fullName: 'Gamma Customer',
        phone: '0907778889',
        role: 'customer',
      },
    ];

    let staffId = '';
    for (const payload of seedRequests) {
      const res = await request(app)
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${tokens.admin}`)
        .send(payload);
      expect(res.status).toBe(201);
      if (payload.role === 'staff') {
        staffId = res.body.id as string;
      }
    }

    // Detail endpoint
    const getDetail = await request(app)
      .get(`/api/v1/users/${staffId}`)
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(getDetail.status).toBe(200);
    expect(getDetail.headers['cache-control']).toBe('no-store');
    expect(AdminUserSchema.parse(getDetail.body)).toMatchObject({
      id: staffId,
      cinemaName: 'AURA Tân Phú',
      isActive: false,
    });

    // Pagination & sorting
    const page1 = await request(app)
      .get('/api/v1/users?page=1&pageSize=2&sortBy=email&sortOrder=asc')
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(page1.status).toBe(200);
    expect(page1.headers['cache-control']).toBe('no-store');
    const parsedPage1 = PaginatedAdminUsersResponseSchema.parse(page1.body);
    expect(parsedPage1.pagination).toEqual({
      page: 1,
      pageSize: 2,
      totalItems: 4,
      totalPages: 2,
    });
    expect(parsedPage1.data.map((u) => u.email)).toEqual([
      'admin@cinema.local',
      'alpha.manager@cinema.local',
    ]);
    expect(JSON.stringify(page1.body)).not.toContain('passwordHash');

    // Filter by role, cinemaId, isActive, and q (name/email/phone)
    const byRole = await request(app)
      .get('/api/v1/users?role=manager')
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(byRole.status).toBe(200);
    expect(byRole.body.data).toHaveLength(1);
    expect(byRole.body.data[0].email).toBe('alpha.manager@cinema.local');

    const byCinema = await request(app)
      .get(`/api/v1/users?cinemaId=${IDS.cinemaB}&isActive=false`)
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(byCinema.status).toBe(200);
    expect(byCinema.body.data).toHaveLength(1);
    expect(byCinema.body.data[0].email).toBe('beta.staff@cinema.local');

    const byPhoneQuery = await request(app)
      .get('/api/v1/users?q=7778889')
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(byPhoneQuery.status).toBe(200);
    expect(byPhoneQuery.body.data).toHaveLength(1);
    expect(byPhoneQuery.body.data[0].email).toBe('gamma.customer@cinema.local');

    // Reject pageSize > 100 and non-whitelisted sortBy
    const overLimit = await request(app)
      .get('/api/v1/users?pageSize=101')
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(overLimit.status).toBe(400);

    const badSort = await request(app)
      .get('/api/v1/users?sortBy=passwordHash')
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(badSort.status).toBe(400);
  });

  it('allows admin to verify a user created with isEmailVerified: false via PATCH /api/v1/users/:userId', async () => {
    const { app, authConfig } = buildTestContext();
    const tokens = await issueRoleTokens(authConfig);

    const createRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        email: 'unverified.staff@cinema.local',
        password: 'Password123!',
        fullName: 'Unverified Staff',
        role: 'staff',
        cinemaId: IDS.cinemaA,
        isEmailVerified: false,
      });
    expect(createRes.status).toBe(201);
    expect(AdminUserSchema.parse(createRes.body).isEmailVerified).toBe(false);

    const patchRes = await request(app)
      .patch(`/api/v1/users/${createRes.body.id as string}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ isEmailVerified: true });
    expect(patchRes.status).toBe(200);
    expect(AdminUserSchema.parse(patchRes.body).isEmailVerified).toBe(true);
  });
});
