import { AdminUserSchema, PaginatedAdminUsersResponseSchema } from '@ctbs/shared';
import type { Express } from 'express';
import { decodeJwt } from 'jose';
import type { Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadAuthConfig, signAccessToken, type AuthConfig } from '../src/auth/index.js';
import { parseApiEnv } from '../src/config/env.js';
import { createDbClient } from '../src/db/client.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import { createLogger } from '../src/lib/logger.js';

const hasTestDatabase = Boolean(process.env.API_TEST_DATABASE_URL?.trim());
const ALLOWED_ORIGIN = 'http://localhost:5173';
const UNKNOWN_UUID = '99999999-9999-4999-8999-999999999999';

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

describe.skipIf(!hasTestDatabase)('Admin User Management API (PostgreSQL 17 integration)', () => {
  let db: Knex;
  let authConfig: AuthConfig;
  let app: Express;
  let adminToken: string;
  let managerToken: string;

  beforeAll(async () => {
    if (!process.env.SEED_DEMO_PASSWORD) {
      process.env.SEED_DEMO_PASSWORD = 'TestDemoPassword123!';
    }

    db = createDbClient('test');
    await db.migrate.latest();
    await db.seed.run();

    authConfig = loadAuthConfig({
      NODE_ENV: 'test',
      JWT_SECRET: '0123456789abcdef0123456789abcdef-pg-admin-users',
      JWT_ISSUER: 'cinema-ticket-booking-system',
      JWT_AUDIENCE: 'cinema-ticket-booking-web',
      CORS_ORIGIN: ALLOWED_ORIGIN,
    });

    const adminSigned = await signAccessToken(
      { userId: SEED_IDS.users.admin, role: 'admin', cinemaId: null },
      authConfig,
    );
    const managerSigned = await signAccessToken(
      {
        userId: SEED_IDS.users.managerLangDaiHoc,
        role: 'manager',
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
      },
      authConfig,
    );
    adminToken = adminSigned.token;
    managerToken = managerSigned.token;

    app = createApp({
      env: parseApiEnv({
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        CORS_ORIGIN: ALLOWED_ORIGIN,
        RATE_LIMIT_WINDOW_MS: '60000',
        RATE_LIMIT_MAX: '1000',
        TRUST_PROXY: 'false',
      }),
      logger: createLogger({ level: 'silent' }),
      database: db,
      authConfig,
      authBcryptRounds: 4,
    });
  });

  beforeEach(async () => {
    await db('users').where('email', 'like', '%@admin-users-test.local').del();
  });

  afterAll(async () => {
    if (db) {
      await db('users').where('email', 'like', '%@admin-users-test.local').del();
      await db.destroy();
    }
  });

  it('enforces 401 and 403 RBAC on /api/v1/users before hitting PostgreSQL', async () => {
    const noToken = await request(app).get('/api/v1/users');
    expect(noToken.status).toBe(401);
    expect(noToken.headers['cache-control']).toBe('no-store');

    const nonAdmin = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        email: 'forbidden@admin-users-test.local',
        password: 'Password123!',
        fullName: 'Forbidden Attempt',
        role: 'staff',
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
      });
    expect(nonAdmin.status).toBe(403);
    expect(nonAdmin.body.error.code).toBe('AUTH_FORBIDDEN_ROLE');
  });

  it('persists staff creation, cinema reassignment, refresh claim propagation, and account_locked revocation in PostgreSQL', async () => {
    const missingCinema = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'missing-cinema@admin-users-test.local',
        password: 'Password123!',
        fullName: 'Missing Cinema',
        role: 'staff',
      });
    expect(missingCinema.status).toBe(400);

    const unknownCinema = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'unknown-cinema@admin-users-test.local',
        password: 'Password123!',
        fullName: 'Unknown Cinema',
        role: 'staff',
        cinemaId: UNKNOWN_UUID,
      });
    expect(unknownCinema.status).toBe(404);
    expect(unknownCinema.body.error.code).toBe('CINEMA_NOT_FOUND');

    const createRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'pg-staff@admin-users-test.local',
        password: 'PgStaffPassword123!',
        fullName: 'PG Test Staff',
        phone: '0908111222',
        role: 'staff',
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
      });
    expect(createRes.status).toBe(201);
    const created = AdminUserSchema.parse(createRes.body);
    expect(created.cinemaId).toBe(SEED_IDS.cinemas.langDaiHoc);
    expect(created.cinemaName).toBe('AURA Làng Đại Học');

    const dupEmail = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'PG-STAFF@admin-users-test.local',
        password: 'PgStaffPassword123!',
        fullName: 'Duplicate Staff',
        role: 'staff',
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
      });
    expect(dupEmail.status).toBe(409);
    expect(dupEmail.body.error.code).toBe('EMAIL_ALREADY_EXISTS');

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'pg-staff@admin-users-test.local',
      password: 'PgStaffPassword123!',
    });
    expect(loginRes.status).toBe(200);
    expect(decodeJwt(loginRes.body.accessToken as string).cinemaId).toBe(
      SEED_IDS.cinemas.langDaiHoc,
    );
    const refreshCookie1 = extractCookieValue(
      loginRes.headers['set-cookie'],
      authConfig.cookieName,
    );

    const switchRes = await request(app)
      .patch(`/api/v1/users/${created.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ cinemaId: SEED_IDS.cinemas.tanPhu });
    expect(switchRes.status).toBe(200);
    expect(AdminUserSchema.parse(switchRes.body)).toMatchObject({
      cinemaId: SEED_IDS.cinemas.tanPhu,
      cinemaName: 'AURA Tân Phú',
    });

    const refreshAfterSwitch = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${refreshCookie1}`);
    expect(refreshAfterSwitch.status).toBe(200);
    expect(decodeJwt(refreshAfterSwitch.body.accessToken as string).cinemaId).toBe(
      SEED_IDS.cinemas.tanPhu,
    );
    const refreshCookie2 = extractCookieValue(
      refreshAfterSwitch.headers['set-cookie'],
      authConfig.cookieName,
    );

    const lockRes = await request(app)
      .patch(`/api/v1/users/${created.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(lockRes.status).toBe(200);
    expect(AdminUserSchema.parse(lockRes.body).isActive).toBe(false);

    const dbUserRow = await db('users')
      .select('is_active', 'locked_at')
      .where({ id: created.id })
      .first();
    expect(dbUserRow?.is_active).toBe(false);
    expect(dbUserRow?.locked_at).not.toBeNull();

    const dbTokenRows = await db('refresh_tokens')
      .select('revoked_at', 'revoked_reason')
      .where({ user_id: created.id });
    expect(dbTokenRows.length).toBeGreaterThanOrEqual(2);
    expect(dbTokenRows.every((r) => r.revoked_at !== null)).toBe(true);
    expect(dbTokenRows.some((r) => r.revoked_reason === 'account_locked')).toBe(true);

    const refreshAfterLock = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', `${authConfig.cookieName}=${refreshCookie2}`);
    expect(refreshAfterLock.status).toBe(401);
    expect(refreshAfterLock.body.error.code).toBe('AUTH_ACCOUNT_LOCKED');

    const unlockRes = await request(app)
      .patch(`/api/v1/users/${created.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: true });
    expect(unlockRes.status).toBe(200);
    expect(AdminUserSchema.parse(unlockRes.body).lockedAt).toBeNull();

    const freshLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'pg-staff@admin-users-test.local',
      password: 'PgStaffPassword123!',
    });
    expect(freshLogin.status).toBe(200);
  });

  it('supports LEFT JOIN filtering, wildcard-safe search, sorting, detail 200/404, and self-lock 409', async () => {
    const createWildcardRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'wild_card@admin-users-test.local',
        password: 'Password123!',
        fullName: '100% Wildcard User',
        role: 'customer',
      });
    expect(createWildcardRes.status).toBe(201);
    const wildcardUserId = createWildcardRes.body.id as string;

    const searchLiteralPercent = await request(app)
      .get(`/api/v1/users?q=${encodeURIComponent('100%')}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(searchLiteralPercent.status).toBe(200);
    const parsedSearch = PaginatedAdminUsersResponseSchema.parse(searchLiteralPercent.body);
    expect(parsedSearch.data.map((u) => u.id)).toEqual([wildcardUserId]);

    const filterSeededStaff = await request(app)
      .get(
        `/api/v1/users?role=staff&cinemaId=${SEED_IDS.cinemas.tanPhu}&sortBy=email&sortOrder=asc`,
      )
      .set('Authorization', `Bearer ${adminToken}`);
    expect(filterSeededStaff.status).toBe(200);
    const parsedStaff = PaginatedAdminUsersResponseSchema.parse(filterSeededStaff.body);
    expect(parsedStaff.data.some((u) => u.cinemaName === 'AURA Tân Phú')).toBe(true);

    const detailRes = await request(app)
      .get(`/api/v1/users/${wildcardUserId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detailRes.status).toBe(200);
    expect(AdminUserSchema.parse(detailRes.body).id).toBe(wildcardUserId);

    const missingDetail = await request(app)
      .get(`/api/v1/users/${UNKNOWN_UUID}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(missingDetail.status).toBe(404);

    const selfLock = await request(app)
      .patch(`/api/v1/users/${SEED_IDS.users.admin}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(selfLock.status).toBe(409);
    expect(selfLock.body.error.code).toBe('ADMIN_SELF_LOCK_FORBIDDEN');
  });

  it('allows admin to verify an unverified account so it can log in', async () => {
    const createRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'unverified-pg@admin-users-test.local',
        password: 'PgStaffPassword123!',
        fullName: 'Unverified PG Staff',
        role: 'staff',
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        isEmailVerified: false,
      });
    expect(createRes.status).toBe(201);
    const created = AdminUserSchema.parse(createRes.body);
    expect(created.isEmailVerified).toBe(false);

    const blockedLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'unverified-pg@admin-users-test.local',
      password: 'PgStaffPassword123!',
    });
    expect(blockedLogin.status).toBe(401);
    expect(blockedLogin.body.error.code).toBe('AUTH_EMAIL_NOT_VERIFIED');

    const verifyRes = await request(app)
      .patch(`/api/v1/users/${created.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isEmailVerified: true });
    expect(verifyRes.status).toBe(200);
    expect(AdminUserSchema.parse(verifyRes.body).isEmailVerified).toBe(true);

    const allowedLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'unverified-pg@admin-users-test.local',
      password: 'PgStaffPassword123!',
    });
    expect(allowedLogin.status).toBe(200);
  });
});
