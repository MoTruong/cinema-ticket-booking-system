import {
  OccupancyReportResponseSchema,
  RevenueReportResponseSchema,
  type OccupancyReportQuery,
  type ReportQuery,
} from '@ctbs/shared';
import knex, { type Knex } from 'knex';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadAuthConfig, signAccessToken, type AuthConfig } from '../src/auth/index.js';
import { parseApiEnv } from '../src/config/env.js';
import { createLogger } from '../src/lib/logger.js';
import type { ReportsRepository } from '../src/repositories/reports.js';

interface CapturedSqlQuery {
  text: string;
  values: unknown[];
}

type QueryResponder = (sql: string, values: unknown[]) => Record<string, unknown>[];

function createMockPgKnex(responder: QueryResponder): {
  db: Knex;
  queries: CapturedSqlQuery[];
} {
  const queries: CapturedSqlQuery[] = [];
  const db = knex({
    client: 'pg',
    connection: { connectionString: 'postgres://mock:mock@127.0.0.1:5432/mock' },
    pool: { min: 0, max: 1 },
  });

  const client = db.client as unknown as {
    acquireConnection: () => Promise<{
      query: (
        cfg: { text: string; values?: unknown[] },
        cb: (
          err: Error | null,
          res?: { command: string; rows: unknown[]; rowCount: number },
        ) => void,
      ) => void;
    }>;
    releaseConnection: () => Promise<void>;
  };

  client.acquireConnection = async () => ({
    query(cfg, cb) {
      queries.push({ text: cfg.text, values: cfg.values ?? [] });
      try {
        const rows = responder(cfg.text, cfg.values ?? []);
        cb(null, { command: 'SELECT', rows, rowCount: rows.length });
      } catch (err) {
        cb(err instanceof Error ? err : new Error(String(err)));
      }
    },
  });
  client.releaseConnection = async () => {};

  return { db, queries };
}

const TEST_IDS = {
  adminUser: '10000000-0000-4000-8000-000000000001',
  customerUser: '10000000-0000-4000-8000-000000000002',
  staffUser: '10000000-0000-4000-8000-000000000003',
  managerCinemaA: '10000000-0000-4000-8000-000000000004',
  cinemaA: '20000000-0000-4000-8000-000000000001',
  cinemaB: '20000000-0000-4000-8000-000000000002',
  screen1A: '40000000-0000-4000-8000-000000000001',
  screen1B: '40000000-0000-4000-8000-000000000002',
  showtime1: '30000000-0000-4000-8000-000000000001',
  showtime2: '30000000-0000-4000-8000-000000000002',
  movieA: '50000000-0000-4000-8000-000000000001',
} as const;

function makeAuthConfig(): AuthConfig {
  return loadAuthConfig({
    NODE_ENV: 'test',
    JWT_SECRET: '0123456789abcdef0123456789abcdef-reports-route-test',
    JWT_ISSUER: 'cinema-ticket-booking-system',
    JWT_AUDIENCE: 'cinema-ticket-booking-web',
    CORS_ORIGIN: 'http://localhost:5173',
  });
}

function createTestEnv() {
  return parseApiEnv({
    NODE_ENV: 'test',
    CORS_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'silent',
    RATE_LIMIT_MAX: '1000',
  });
}

async function issueTokens(authConfig: AuthConfig) {
  const admin = await signAccessToken(
    { userId: TEST_IDS.adminUser, role: 'admin', cinemaId: null },
    authConfig,
  );
  const customer = await signAccessToken(
    { userId: TEST_IDS.customerUser, role: 'customer', cinemaId: null },
    authConfig,
  );
  const staff = await signAccessToken(
    { userId: TEST_IDS.staffUser, role: 'staff', cinemaId: TEST_IDS.cinemaA },
    authConfig,
  );
  const manager = await signAccessToken(
    { userId: TEST_IDS.managerCinemaA, role: 'manager', cinemaId: TEST_IDS.cinemaA },
    authConfig,
  );
  const expired = await signAccessToken(
    { userId: TEST_IDS.adminUser, role: 'admin', cinemaId: null },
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

function setupStubbedApp() {
  const authConfig = makeAuthConfig();
  const calls: ReportQuery[] = [];
  const occupancyCalls: OccupancyReportQuery[] = [];
  const repo: ReportsRepository = {
    getRevenueReport: vi.fn(async (query: ReportQuery) => {
      calls.push(query);
      return {
        from: query.from,
        to: query.to,
        groupBy: query.groupBy,
        summary: {
          totalBookings: 2,
          totalTicketsSold: 3,
          totalSeatsRevenueVnd: 395000,
          totalConcessionsRevenueVnd: 95000,
          totalRevenueVnd: 490000,
        },
        buckets: [
          {
            key: '2026-12-20',
            label: '20/12/2026',
            bookingsCount: 2,
            ticketsSold: 3,
            seatsRevenueVnd: 395000,
            concessionsRevenueVnd: 95000,
            totalRevenueVnd: 490000,
          },
        ],
      };
    }),
    getOccupancyReport: vi.fn(async (query: OccupancyReportQuery) => {
      occupancyCalls.push(query);
      return {
        from: query.from,
        to: query.to,
        totalShowtimes: 2,
        totalSeats: 30,
        totalSoldSeats: 3,
        averageOccupancyRate: 10,
        items: [
          {
            showtimeId: TEST_IDS.showtime1,
            cinemaId: query.cinemaId ?? TEST_IDS.cinemaA,
            cinemaName: 'AURA Làng Đại Học',
            screenId: TEST_IDS.screen1A,
            screenName: 'Phòng 01',
            movieId: query.movieId ?? TEST_IDS.movieA,
            movieTitle: 'Hành Trình Ngân Hà',
            startsAt: '2026-12-20T07:00:00.000Z',
            totalSeats: 10,
            soldSeats: 1,
            occupancyRate: 10,
          },
          {
            showtimeId: TEST_IDS.showtime2,
            cinemaId: query.cinemaId ?? TEST_IDS.cinemaA,
            cinemaName: 'AURA Làng Đại Học',
            screenId: TEST_IDS.screen1B,
            screenName: 'Phòng 02',
            movieId: query.movieId ?? TEST_IDS.movieA,
            movieTitle: 'Hành Trình Ngân Hà',
            startsAt: '2026-12-20T12:00:00.000Z',
            totalSeats: 20,
            soldSeats: 2,
            occupancyRate: 10,
          },
        ],
      };
    }),
  };

  const app = createApp({
    env: createTestEnv(),
    logger: createLogger({ level: 'silent' }),
    authConfig,
    reportsRepo: repo,
  });

  return { app, authConfig, repo, calls, occupancyCalls };
}

describe('GET /api/v1/reports/revenue (Supertest + RBAC + Scope + CTE SQL)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) {
        await fn();
      }
    }
  });

  it('rejects unauthenticated (401), malformed/expired (401), and customer/staff (403) with no-store', async () => {
    const { app, authConfig, calls } = setupStubbedApp();
    const tokens = await issueTokens(authConfig);
    const url = '/api/v1/reports/revenue?from=2026-12-20&to=2026-12-20';

    const missingRes = await request(app).get(url);
    expect(missingRes.status).toBe(401);
    expect(missingRes.body.error.code).toBe('AUTH_MISSING_TOKEN');
    expect(missingRes.headers['cache-control']).toBe('no-store');

    const malformedRes = await request(app).get(url).set('Authorization', 'Bearer bad-token');
    expect(malformedRes.status).toBe(401);
    expect(malformedRes.body.error.code).toBe('AUTH_INVALID_TOKEN');
    expect(malformedRes.headers['cache-control']).toBe('no-store');

    const expiredRes = await request(app).get(url).set('Authorization', `Bearer ${tokens.expired}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe('AUTH_TOKEN_EXPIRED');
    expect(expiredRes.headers['cache-control']).toBe('no-store');

    for (const forbiddenToken of [tokens.customer, tokens.staff]) {
      const forbiddenRes = await request(app)
        .get(url)
        .set('Authorization', `Bearer ${forbiddenToken}`);
      expect(forbiddenRes.status).toBe(403);
      expect(forbiddenRes.body.error.code).toBe('AUTH_FORBIDDEN_ROLE');
      expect(forbiddenRes.headers['cache-control']).toBe('no-store');
    }

    expect(calls).toHaveLength(0);
  });

  it('enforces manager cinema scope (default own cinema, allow matching, reject other cinema 403)', async () => {
    const { app, authConfig, calls } = setupStubbedApp();
    const tokens = await issueTokens(authConfig);

    // Manager omits cinemaId -> implicitly scoped to cinemaA
    const defaultScopeRes = await request(app)
      .get('/api/v1/reports/revenue?from=2026-12-20&to=2026-12-20')
      .set('Authorization', `Bearer ${tokens.manager}`);
    expect(defaultScopeRes.status).toBe(200);
    expect(defaultScopeRes.headers['cache-control']).toBe('no-store');
    expect(calls[0]).toEqual({
      from: '2026-12-20',
      to: '2026-12-20',
      groupBy: 'day',
      cinemaId: TEST_IDS.cinemaA,
    });

    // Manager passes matching cinemaA -> 200
    const matchingRes = await request(app)
      .get(`/api/v1/reports/revenue?from=2026-12-20&to=2026-12-20&cinemaId=${TEST_IDS.cinemaA}`)
      .set('Authorization', `Bearer ${tokens.manager}`);
    expect(matchingRes.status).toBe(200);

    // Manager requests cinemaB -> 403 AUTH_CINEMA_SCOPE_FORBIDDEN and repo not called again
    const crossCinemaRes = await request(app)
      .get(`/api/v1/reports/revenue?from=2026-12-20&to=2026-12-20&cinemaId=${TEST_IDS.cinemaB}`)
      .set('Authorization', `Bearer ${tokens.manager}`);
    expect(crossCinemaRes.status).toBe(403);
    expect(crossCinemaRes.body.error.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');
    expect(crossCinemaRes.headers['cache-control']).toBe('no-store');
    expect(calls).toHaveLength(2);
  });

  it('allows admin chain-wide or filtered queries and validates query parameters (400)', async () => {
    const { app, authConfig, calls } = setupStubbedApp();
    const tokens = await issueTokens(authConfig);

    // Admin chain-wide
    const chainWideRes = await request(app)
      .get('/api/v1/reports/revenue?from=2026-12-01&to=2026-12-31')
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(chainWideRes.status).toBe(200);
    expect(calls[0]).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
      groupBy: 'day',
    });

    // Admin filtered by cinema, movie, and groupBy=movie
    const filteredRes = await request(app)
      .get(
        `/api/v1/reports/revenue?from=2026-12-01&to=2026-12-31&cinemaId=${TEST_IDS.cinemaB}&movieId=${TEST_IDS.movieA}&groupBy=movie`,
      )
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(filteredRes.status).toBe(200);
    expect(calls[1]).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
      cinemaId: TEST_IDS.cinemaB,
      movieId: TEST_IDS.movieA,
      groupBy: 'movie',
    });

    // Invalid query parameters -> 400 VALIDATION_ERROR
    const badQueries = [
      '/api/v1/reports/revenue',
      '/api/v1/reports/revenue?from=2026-12-20',
      '/api/v1/reports/revenue?from=2026-12-21&to=2026-12-20',
      '/api/v1/reports/revenue?from=20/12/2026&to=2026-12-20',
      '/api/v1/reports/revenue?from=2026-12-20&to=2026-12-20&cinemaId=not-a-uuid',
      '/api/v1/reports/revenue?from=2026-12-20&to=2026-12-20&movieId=not-a-uuid',
      '/api/v1/reports/revenue?from=2026-12-20&to=2026-12-20&groupBy=password_hash',
    ];

    for (const badUrl of badQueries) {
      const res = await request(app).get(badUrl).set('Authorization', `Bearer ${tokens.admin}`);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.headers['cache-control']).toBe('no-store');
    }
  });

  it('builds parameterized CTE SQL across all 4 groupBy modes without joining booking_concessions', async () => {
    const authConfig = makeAuthConfig();
    const { db, queries } = createMockPgKnex((sql) => {
      if (sql.includes('from "cinemas"')) {
        return [];
      }
      if (sql.includes('"c"."name"')) {
        return [
          {
            bucket_key: TEST_IDS.cinemaA,
            bucket_label: 'AURA Làng Đại Học',
            bookings_count: '2',
            tickets_sold: '3',
            seats_revenue_vnd: '395000',
            concessions_revenue_vnd: '95000',
            total_revenue_vnd: '490000',
          },
        ];
      }
      if (sql.includes('"m"."title"')) {
        return [
          {
            bucket_key: TEST_IDS.movieA,
            bucket_label: 'Mẹ Mìn',
            bookings_count: '2',
            tickets_sold: '3',
            seats_revenue_vnd: '395000',
            concessions_revenue_vnd: '95000',
            total_revenue_vnd: '490000',
          },
        ];
      }
      if (sql.includes("'MM/YYYY'")) {
        return [
          {
            bucket_key: '2026-12',
            bucket_label: '12/2026',
            bookings_count: '2',
            tickets_sold: '3',
            seats_revenue_vnd: '395000',
            concessions_revenue_vnd: '95000',
            total_revenue_vnd: '490000',
          },
        ];
      }
      return [
        {
          bucket_key: '2026-12-20',
          bucket_label: '20/12/2026',
          bookings_count: '2',
          tickets_sold: '3',
          seats_revenue_vnd: '395000',
          concessions_revenue_vnd: '95000',
          total_revenue_vnd: '490000',
        },
      ];
    });
    cleanups.push(() => db.destroy());

    const app = createApp({
      env: createTestEnv(),
      logger: createLogger({ level: 'silent' }),
      database: db,
      authConfig,
    });
    const tokens = await issueTokens(authConfig);

    for (const groupBy of ['day', 'month', 'cinema', 'movie'] as const) {
      const res = await request(app)
        .get(`/api/v1/reports/revenue?from=2026-12-20&to=2026-12-21&groupBy=${groupBy}`)
        .set('Authorization', `Bearer ${tokens.admin}`);
      expect(res.status).toBe(200);
      const parsed = RevenueReportResponseSchema.parse(res.body);
      expect(parsed.groupBy).toBe(groupBy);
      expect(parsed.summary).toEqual({
        totalBookings: 2,
        totalTicketsSold: 3,
        totalSeatsRevenueVnd: 395000,
        totalConcessionsRevenueVnd: 95000,
        totalRevenueVnd: 490000,
      });
    }

    expect(queries).toHaveLength(4);
    for (const q of queries) {
      const normalized = q.text.toLowerCase();
      expect(normalized).toContain('"filtered_bookings" as');
      expect(normalized).toContain('"booking_ticket_counts" as');
      expect(normalized).not.toContain('booking_concessions');
      expect(q.values).toEqual(
        expect.arrayContaining([
          'confirmed',
          '2026-12-19T17:00:00.000Z',
          '2026-12-21T17:00:00.000Z',
        ]),
      );
    }

    expect(queries[0]?.text.toLowerCase()).not.toContain('join "cinemas"');
    expect(queries[0]?.text.toLowerCase()).not.toContain('join "movies"');
    expect(queries[2]?.text.toLowerCase()).toContain('join "cinemas"');
    expect(queries[3]?.text.toLowerCase()).toContain('join "movies"');
  });

  it('ignores cinemaId in GET request body and filters both b.cinema_id and s.cinema_id when queried', async () => {
    const { app, authConfig, calls } = setupStubbedApp();
    const tokens = await issueTokens(authConfig);

    const bodySpoofRes = await request(app)
      .get('/api/v1/reports/revenue?from=2026-12-20&to=2026-12-20')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ cinemaId: 'not-a-uuid' });
    expect(bodySpoofRes.status).toBe(200);
    expect(calls[0]).toEqual({
      from: '2026-12-20',
      to: '2026-12-20',
      groupBy: 'day',
    });
    expect(calls[0]?.cinemaId).toBeUndefined();

    const { db, queries } = createMockPgKnex(() => []);
    cleanups.push(() => db.destroy());
    const sqlApp = createApp({
      env: createTestEnv(),
      logger: createLogger({ level: 'silent' }),
      database: db,
      authConfig,
    });
    const scopedRes = await request(sqlApp)
      .get(`/api/v1/reports/revenue?from=2026-12-20&to=2026-12-20&cinemaId=${TEST_IDS.cinemaB}`)
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(scopedRes.status).toBe(200);
    expect(queries).toHaveLength(1);
    const sql = queries[0]!.text.toLowerCase();
    expect(sql).toContain('"b"."cinema_id" = $4');
    expect(sql).toContain('"s"."cinema_id" = $5');
    expect(queries[0]!.values.slice(3, 5)).toEqual([TEST_IDS.cinemaB, TEST_IDS.cinemaB]);
  });
});

describe('GET /api/v1/reports/occupancy (Supertest + RBAC + Scope + CTE SQL)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) {
        await fn();
      }
    }
  });

  it('rejects unauthenticated (401), malformed/expired (401), and customer/staff (403) with no-store', async () => {
    const { app, authConfig, occupancyCalls } = setupStubbedApp();
    const tokens = await issueTokens(authConfig);
    const url = '/api/v1/reports/occupancy?from=2026-12-20&to=2026-12-20';

    const missingRes = await request(app).get(url);
    expect(missingRes.status).toBe(401);
    expect(missingRes.body.error.code).toBe('AUTH_MISSING_TOKEN');
    expect(missingRes.headers['cache-control']).toBe('no-store');

    const malformedRes = await request(app).get(url).set('Authorization', 'Bearer bad-token');
    expect(malformedRes.status).toBe(401);
    expect(malformedRes.body.error.code).toBe('AUTH_INVALID_TOKEN');
    expect(malformedRes.headers['cache-control']).toBe('no-store');

    const expiredRes = await request(app).get(url).set('Authorization', `Bearer ${tokens.expired}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe('AUTH_TOKEN_EXPIRED');
    expect(expiredRes.headers['cache-control']).toBe('no-store');

    for (const forbiddenToken of [tokens.customer, tokens.staff]) {
      const forbiddenRes = await request(app)
        .get(url)
        .set('Authorization', `Bearer ${forbiddenToken}`);
      expect(forbiddenRes.status).toBe(403);
      expect(forbiddenRes.body.error.code).toBe('AUTH_FORBIDDEN_ROLE');
      expect(forbiddenRes.headers['cache-control']).toBe('no-store');
    }

    expect(occupancyCalls).toHaveLength(0);
  });

  it('enforces manager cinema scope and ignores GET body cinemaId spoofing', async () => {
    const { app, authConfig, occupancyCalls } = setupStubbedApp();
    const tokens = await issueTokens(authConfig);

    const defaultScopeRes = await request(app)
      .get('/api/v1/reports/occupancy?from=2026-12-20&to=2026-12-20')
      .set('Authorization', `Bearer ${tokens.manager}`);
    expect(defaultScopeRes.status).toBe(200);
    expect(defaultScopeRes.headers['cache-control']).toBe('no-store');
    expect(occupancyCalls[0]).toEqual({
      from: '2026-12-20',
      to: '2026-12-20',
      cinemaId: TEST_IDS.cinemaA,
    });

    const matchingRes = await request(app)
      .get(`/api/v1/reports/occupancy?from=2026-12-20&to=2026-12-20&cinemaId=${TEST_IDS.cinemaA}`)
      .set('Authorization', `Bearer ${tokens.manager}`);
    expect(matchingRes.status).toBe(200);

    const crossCinemaRes = await request(app)
      .get(`/api/v1/reports/occupancy?from=2026-12-20&to=2026-12-20&cinemaId=${TEST_IDS.cinemaB}`)
      .set('Authorization', `Bearer ${tokens.manager}`);
    expect(crossCinemaRes.status).toBe(403);
    expect(crossCinemaRes.body.error.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');
    expect(crossCinemaRes.headers['cache-control']).toBe('no-store');

    const bodySpoofRes = await request(app)
      .get('/api/v1/reports/occupancy?from=2026-12-20&to=2026-12-20')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ cinemaId: 'not-a-uuid' });
    expect(bodySpoofRes.status).toBe(200);
    expect(occupancyCalls[2]).toEqual({
      from: '2026-12-20',
      to: '2026-12-20',
    });
    expect(occupancyCalls).toHaveLength(3);
  });

  it('allows admin chain-wide or filtered queries, strips groupBy, and validates query parameters (400)', async () => {
    const { app, authConfig, occupancyCalls } = setupStubbedApp();
    const tokens = await issueTokens(authConfig);

    const chainWideRes = await request(app)
      .get('/api/v1/reports/occupancy?from=2026-12-01&to=2026-12-31&groupBy=day')
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(chainWideRes.status).toBe(200);
    expect(OccupancyReportResponseSchema.parse(chainWideRes.body)).toBeTruthy();
    expect(occupancyCalls[0]).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });

    const filteredRes = await request(app)
      .get(
        `/api/v1/reports/occupancy?from=2026-12-01&to=2026-12-31&cinemaId=${TEST_IDS.cinemaB}&movieId=${TEST_IDS.movieA}`,
      )
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(filteredRes.status).toBe(200);
    expect(occupancyCalls[1]).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
      cinemaId: TEST_IDS.cinemaB,
      movieId: TEST_IDS.movieA,
    });

    const badQueries = [
      '/api/v1/reports/occupancy',
      '/api/v1/reports/occupancy?from=2026-12-20',
      '/api/v1/reports/occupancy?from=2026-12-21&to=2026-12-20',
      '/api/v1/reports/occupancy?from=20/12/2026&to=2026-12-20',
      '/api/v1/reports/occupancy?from=2026-12-20&to=2026-12-20&cinemaId=not-a-uuid',
      '/api/v1/reports/occupancy?from=2026-12-20&to=2026-12-20&movieId=not-a-uuid',
    ];

    for (const badUrl of badQueries) {
      const res = await request(app).get(badUrl).set('Authorization', `Bearer ${tokens.admin}`);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.headers['cache-control']).toBe('no-store');
    }
  });

  it('builds 3-CTE SQL with left joins for zero-ticket showtimes and computes capacity-weighted rate', async () => {
    const authConfig = makeAuthConfig();
    const { db, queries } = createMockPgKnex(() => [
      {
        showtime_id: TEST_IDS.showtime1,
        cinema_id: TEST_IDS.cinemaA,
        cinema_name: 'AURA Làng Đại Học',
        screen_id: TEST_IDS.screen1A,
        screen_name: 'Phòng 01',
        movie_id: TEST_IDS.movieA,
        movie_title: 'Hành Trình Ngân Hà',
        starts_at: '2026-12-20T07:00:00.000Z',
        total_seats: '10',
        sold_seats: '0',
      },
      {
        showtime_id: TEST_IDS.showtime2,
        cinema_id: TEST_IDS.cinemaA,
        cinema_name: 'AURA Làng Đại Học',
        screen_id: TEST_IDS.screen1B,
        screen_name: 'Phòng 02',
        movie_id: TEST_IDS.movieA,
        movie_title: 'Hành Trình Ngân Hà',
        starts_at: '2026-12-20T12:00:00.000Z',
        total_seats: '20',
        sold_seats: '2',
      },
    ]);
    cleanups.push(() => db.destroy());

    const app = createApp({
      env: createTestEnv(),
      logger: createLogger({ level: 'silent' }),
      database: db,
      authConfig,
    });
    const tokens = await issueTokens(authConfig);

    const res = await request(app)
      .get(
        `/api/v1/reports/occupancy?from=2026-12-20&to=2026-12-21&cinemaId=${TEST_IDS.cinemaA}&movieId=${TEST_IDS.movieA}`,
      )
      .set('Authorization', `Bearer ${tokens.admin}`);

    expect(res.status).toBe(200);
    const parsed = OccupancyReportResponseSchema.parse(res.body);
    expect(parsed).toEqual({
      from: '2026-12-20',
      to: '2026-12-21',
      totalShowtimes: 2,
      totalSeats: 30,
      totalSoldSeats: 2,
      averageOccupancyRate: 6.67,
      items: [
        {
          showtimeId: TEST_IDS.showtime1,
          cinemaId: TEST_IDS.cinemaA,
          cinemaName: 'AURA Làng Đại Học',
          screenId: TEST_IDS.screen1A,
          screenName: 'Phòng 01',
          movieId: TEST_IDS.movieA,
          movieTitle: 'Hành Trình Ngân Hà',
          startsAt: '2026-12-20T07:00:00.000Z',
          totalSeats: 10,
          soldSeats: 0,
          occupancyRate: 0,
        },
        {
          showtimeId: TEST_IDS.showtime2,
          cinemaId: TEST_IDS.cinemaA,
          cinemaName: 'AURA Làng Đại Học',
          screenId: TEST_IDS.screen1B,
          screenName: 'Phòng 02',
          movieId: TEST_IDS.movieA,
          movieTitle: 'Hành Trình Ngân Hà',
          startsAt: '2026-12-20T12:00:00.000Z',
          totalSeats: 20,
          soldSeats: 2,
          occupancyRate: 10,
        },
      ],
    });

    expect(queries).toHaveLength(1);
    const q = queries[0]!;
    const sql = q.text.toLowerCase();
    expect(sql).toContain('"filtered_showtimes" as');
    expect(sql).toContain('"screen_capacities" as');
    expect(sql).toContain('"sold_seat_counts" as');
    expect(sql).toContain('left join "screen_capacities" as "cap"');
    expect(sql).toContain('left join "sold_seat_counts" as "ssc"');
    expect(sql).toContain('"s"."status" in ($1, $2, $3)');
    expect(sql).toContain('"s"."cinema_id" = $6');
    expect(sql).toContain('"s"."movie_id" = $7');
    expect(sql).toContain('"st"."is_active" = $8');
    expect(sql).toContain('"b"."status" = $9');
    expect(sql).toContain('"bs"."status" = $10');
    expect(sql).toContain('order by "fs"."starts_at" asc, "fs"."showtime_id" asc');
    expect(q.values).toEqual([
      'on_sale',
      'started',
      'completed',
      '2026-12-19T17:00:00.000Z',
      '2026-12-21T17:00:00.000Z',
      TEST_IDS.cinemaA,
      TEST_IDS.movieA,
      true,
      'confirmed',
      'confirmed',
    ]);
  });
});
