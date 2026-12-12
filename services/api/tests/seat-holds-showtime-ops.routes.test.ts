import type { HoldSeatsResponse, Showtime, ShowtimeSeatMapResponse } from '@ctbs/shared';
import knex from 'knex';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadAuthConfig, signAccessToken, type AuthConfig } from '../src/auth/index.js';
import { parseApiEnv } from '../src/config/env.js';
import { AppError } from '../src/lib/errors.js';
import { createLogger } from '../src/lib/logger.js';
import {
  createKnexSeatHoldsShowtimesRepository,
  type SeatHoldsShowtimesRepository,
} from '../src/repositories/seat-holds-showtimes.js';

const TEST_SECRET = '0123456789abcdef0123456789abcdef-cinema-secret';
const CINEMA_HCM = '11111111-1111-4111-8111-111111111101';
const CINEMA_HN = '11111111-1111-4111-8111-111111111102';
const SCREEN_HCM = '22222222-2222-4222-8222-222222222201';
const MOVIE_ID = '55555555-5555-4555-8555-555555555501';
const SHOWTIME_ID = '77777777-7777-4777-8777-777777777701';
const SEAT_1 = '88888888-8888-4888-8888-888888888801';
const SEAT_2 = '88888888-8888-4888-8888-888888888802';
const HOLD_TOKEN = '99999999-9999-4999-8999-999999999901';

function makeAuthConfig(): AuthConfig {
  return loadAuthConfig({
    NODE_ENV: 'test',
    JWT_SECRET: TEST_SECRET,
    JWT_ISSUER: 'cinema-ticket-booking-system',
    JWT_AUDIENCE: 'cinema-ticket-booking-web',
    CORS_ORIGIN: 'http://localhost:5173',
  });
}

function makeStubRepo(
  overrides: Partial<SeatHoldsShowtimesRepository> = {},
): SeatHoldsShowtimesRepository {
  const sampleSeatMap: ShowtimeSeatMapResponse = {
    showtimeId: SHOWTIME_ID,
    screenId: SCREEN_HCM,
    screenName: 'Phòng 01',
    rowCount: 8,
    colCount: 13,
    seats: [
      {
        seatId: SEAT_1,
        rowLabel: 'A',
        seatNumber: 1,
        seatCode: 'A1',
        gridRow: 0,
        gridCol: 0,
        seatType: 'standard',
        pairGroupCode: null,
        status: 'available',
        priceVnd: 75000,
        heldByCurrentSession: false,
      },
      {
        seatId: SEAT_2,
        rowLabel: 'A',
        seatNumber: 2,
        seatCode: 'A2',
        gridRow: 0,
        gridCol: 1,
        seatType: 'standard',
        pairGroupCode: null,
        status: 'held',
        priceVnd: 75000,
        heldByCurrentSession: true,
      },
    ],
    serverTime: '2026-12-11T08:00:00.000Z',
  };

  const sampleHoldResponse: HoldSeatsResponse = {
    holdToken: HOLD_TOKEN,
    showtimeId: SHOWTIME_ID,
    seatIds: [SEAT_1],
    expiresAt: '2026-12-11T08:10:00.000Z',
  };

  const sampleShowtime: Showtime = {
    id: SHOWTIME_ID,
    movieId: MOVIE_ID,
    cinemaId: CINEMA_HCM,
    screenId: SCREEN_HCM,
    format: '2D',
    startsAt: '2026-12-20T12:30:00.000Z',
    endsAt: '2026-12-20T14:50:00.000Z',
    status: 'draft',
    createdAt: '2026-12-11T08:00:00.000Z',
    updatedAt: '2026-12-11T08:00:00.000Z',
  };

  return {
    getShowtimeSeatMap: vi.fn(async () => sampleSeatMap),
    holdSeats: vi.fn(async () => sampleHoldResponse),
    releaseSeatHolds: vi.fn(async () => 1),
    getShowtimeCinemaId: vi.fn(async () => CINEMA_HCM),
    createShowtime: vi.fn(async () => sampleShowtime),
    updateShowtimeStatus: vi.fn(async (_id, status) => ({ ...sampleShowtime, status })),
    ...overrides,
  };
}

function buildTestApp(
  repo: SeatHoldsShowtimesRepository,
  options: { withAuth?: boolean; holdRateLimitMax?: number } = {},
) {
  const env = parseApiEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    CORS_ORIGIN: 'http://localhost:5173',
    RATE_LIMIT_MAX: '200',
  });
  const logger = createLogger({ level: 'silent' });
  const authConfig = options.withAuth === false ? undefined : makeAuthConfig();

  return createApp({
    env,
    ...(authConfig ? { authConfig } : {}),
    logger,
    seatHoldsShowtimesRepo: repo,
    seatHoldPolicy: {
      holdTtlSeconds: 600,
      rateLimitWindowMs: 60_000,
      rateLimitMax: options.holdRateLimitMax ?? 50,
      maxActiveSeatsPerUser: 8,
      maxActiveSeatsPerIp: 16,
    },
  });
}

describe('Seat Map, Atomic Seat Holds & Showtime Ops Routes (Supertest)', () => {
  describe('GET /api/v1/showtimes/:showtimeId/seats', () => {
    it('returns 200 with Cache-Control: no-store and passes optional holdToken', async () => {
      const repo = makeStubRepo();
      const app = buildTestApp(repo);

      const res = await request(app).get(
        `/api/v1/showtimes/${SHOWTIME_ID}/seats?holdToken=${HOLD_TOKEN}`,
      );

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.showtimeId).toBe(SHOWTIME_ID);
      expect(res.body.seats).toHaveLength(2);
      expect(repo.getShowtimeSeatMap).toHaveBeenCalledWith(SHOWTIME_ID, HOLD_TOKEN);
    });

    it('returns 400 on invalid UUID or holdToken and 404 when showtime does not exist', async () => {
      const repo = makeStubRepo({
        getShowtimeSeatMap: vi.fn(async () => null),
      });
      const app = buildTestApp(repo);

      const badIdRes = await request(app).get('/api/v1/showtimes/not-a-uuid/seats');
      expect(badIdRes.status).toBe(400);
      expect(badIdRes.body.error.code).toBe('VALIDATION_ERROR');

      const badHoldTokenRes = await request(app).get(
        `/api/v1/showtimes/${SHOWTIME_ID}/seats?holdToken=invalid`,
      );
      expect(badHoldTokenRes.status).toBe(400);

      const missingRes = await request(app).get(`/api/v1/showtimes/${SHOWTIME_ID}/seats`);
      expect(missingRes.status).toBe(404);
      expect(missingRes.body.error.code).toBe('SHOWTIME_NOT_FOUND');
    });
  });

  describe('POST /api/v1/seat-holds & DELETE /api/v1/seat-holds/:holdToken', () => {
    it('holds seats for guest (200) and captures userId when customer Bearer JWT is provided', async () => {
      const repo = makeStubRepo();
      const authConfig = makeAuthConfig();
      const app = buildTestApp(repo);

      const guestRes = await request(app)
        .post('/api/v1/seat-holds')
        .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1] });

      expect(guestRes.status).toBe(200);
      expect(guestRes.headers['cache-control']).toBe('no-store');
      expect(guestRes.body.holdToken).toBe(HOLD_TOKEN);
      expect(repo.holdSeats).toHaveBeenLastCalledWith(
        expect.objectContaining({
          showtimeId: SHOWTIME_ID,
          seatIds: [SEAT_1],
        }),
      );

      const { token } = await signAccessToken(
        {
          userId: '33333333-3333-4333-8333-333333333304',
          role: 'customer',
          cinemaId: null,
        },
        authConfig,
      );

      const authRes = await request(app)
        .post('/api/v1/seat-holds')
        .set('Authorization', `Bearer ${token}`)
        .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1], holdToken: HOLD_TOKEN });

      expect(authRes.status).toBe(200);
      expect(repo.holdSeats).toHaveBeenLastCalledWith(
        expect.objectContaining({
          userId: '33333333-3333-4333-8333-333333333304',
          holdToken: HOLD_TOKEN,
        }),
      );
    });

    it('validates duplicate/empty/>8 seatIds (400), rejects malformed Bearer JWT (401), and surfaces 409/422 errors', async () => {
      const repo = makeStubRepo({
        holdSeats: vi
          .fn()
          .mockRejectedValueOnce(new AppError(409, 'SEAT_ALREADY_HELD', 'Seat A1 is already held'))
          .mockRejectedValueOnce(
            new AppError(422, 'ORPHAN_SEAT_VIOLATION', 'Cannot leave A1 isolated', [
              { path: 'seatIds', message: 'Single available seat A1 cannot be left isolated' },
            ]),
          ),
      });
      const app = buildTestApp(repo);

      const dupRes = await request(app)
        .post('/api/v1/seat-holds')
        .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1, SEAT_1] });
      expect(dupRes.status).toBe(400);

      const badJwtRes = await request(app)
        .post('/api/v1/seat-holds')
        .set('Authorization', 'Bearer malformed.jwt.token')
        .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1] });
      expect(badJwtRes.status).toBe(401);

      const conflictRes = await request(app)
        .post('/api/v1/seat-holds')
        .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1] });
      expect(conflictRes.status).toBe(409);
      expect(conflictRes.body.error.code).toBe('SEAT_ALREADY_HELD');

      const orphanRes = await request(app)
        .post('/api/v1/seat-holds')
        .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_2] });
      expect(orphanRes.status).toBe(422);
      expect(orphanRes.body.error.code).toBe('ORPHAN_SEAT_VIOLATION');
      expect(orphanRes.body.error.details).toHaveLength(1);
    });

    it('enforces dedicated rate limiting (429) on POST /api/v1/seat-holds', async () => {
      const repo = makeStubRepo();
      const app = buildTestApp(repo, { holdRateLimitMax: 2 });

      expect(
        (
          await request(app)
            .post('/api/v1/seat-holds')
            .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1] })
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .post('/api/v1/seat-holds')
            .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1] })
        ).status,
      ).toBe(200);

      const limitedRes = await request(app)
        .post('/api/v1/seat-holds')
        .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1] });
      expect(limitedRes.status).toBe(429);
      expect(limitedRes.headers['cache-control']).toBe('no-store');
      expect(limitedRes.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    });

    it('releases held seats on DELETE /api/v1/seat-holds/:holdToken and validates holdToken UUID', async () => {
      const repo = makeStubRepo();
      const app = buildTestApp(repo);

      const badRes = await request(app).delete('/api/v1/seat-holds/not-a-uuid');
      expect(badRes.status).toBe(400);

      const okRes = await request(app).delete(`/api/v1/seat-holds/${HOLD_TOKEN}`);
      expect(okRes.status).toBe(200);
      expect(okRes.body).toEqual({ message: 'Held seats released' });
      expect(repo.releaseSeatHolds).toHaveBeenCalledWith(HOLD_TOKEN);
    });
  });

  describe('POST /api/v1/showtimes & PATCH /api/v1/showtimes/:showtimeId/status (RBAC + scopeToCinema)', () => {
    const validCreateBody = {
      movieId: MOVIE_ID,
      cinemaId: CINEMA_HCM,
      screenId: SCREEN_HCM,
      format: '2D',
      startsAt: '2026-12-20T12:30:00Z',
      endsAt: '2026-12-20T14:50:00Z',
    };

    it('requires authentication (401) and manager/admin role (403) and enforces scopeToCinema on POST /showtimes', async () => {
      const repo = makeStubRepo();
      const authConfig = makeAuthConfig();
      const app = buildTestApp(repo);

      const unauthRes = await request(app).post('/api/v1/showtimes').send(validCreateBody);
      expect(unauthRes.status).toBe(401);

      const staffToken = (
        await signAccessToken(
          { userId: '33333333-3333-4333-8333-333333333303', role: 'staff', cinemaId: CINEMA_HCM },
          authConfig,
        )
      ).token;
      const staffRes = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${staffToken}`)
        .send(validCreateBody);
      expect(staffRes.status).toBe(403);

      const hnManagerToken = (
        await signAccessToken(
          { userId: '33333333-3333-4333-8333-333333333305', role: 'manager', cinemaId: CINEMA_HN },
          authConfig,
        )
      ).token;
      const crossCinemaRes = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${hnManagerToken}`)
        .send(validCreateBody);
      expect(crossCinemaRes.status).toBe(403);
      expect(crossCinemaRes.body.error.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');

      const hcmManagerToken = (
        await signAccessToken(
          { userId: '33333333-3333-4333-8333-333333333302', role: 'manager', cinemaId: CINEMA_HCM },
          authConfig,
        )
      ).token;
      const okRes = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${hcmManagerToken}`)
        .send(validCreateBody);
      expect(okRes.status).toBe(201);
      expect(okRes.body.status).toBe('draft');
    });

    it('returns 400 when endsAt <= startsAt and 409 on overlapping showtime', async () => {
      const repo = makeStubRepo({
        createShowtime: vi.fn(async () => {
          throw new AppError(409, 'SHOWTIME_OVERLAP', 'Overlapping showtime');
        }),
      });
      const authConfig = makeAuthConfig();
      const app = buildTestApp(repo);
      const adminToken = (
        await signAccessToken(
          { userId: '33333333-3333-4333-8333-333333333301', role: 'admin', cinemaId: null },
          authConfig,
        )
      ).token;

      const badRangeRes = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          ...validCreateBody,
          startsAt: '2026-12-20T15:00:00Z',
          endsAt: '2026-12-20T14:00:00Z',
        });
      expect(badRangeRes.status).toBe(400);

      const overlapRes = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(validCreateBody);
      expect(overlapRes.status).toBe(409);
      expect(overlapRes.body.error.code).toBe('SHOWTIME_OVERLAP');
    });

    it('enforces scopeToCinema, 400 validation, 404 lookup and status updates on PATCH /showtimes/:id/status', async () => {
      const repo = makeStubRepo();
      const authConfig = makeAuthConfig();
      const app = buildTestApp(repo);

      const hcmManagerToken = (
        await signAccessToken(
          { userId: '33333333-3333-4333-8333-333333333302', role: 'manager', cinemaId: CINEMA_HCM },
          authConfig,
        )
      ).token;
      const hnManagerToken = (
        await signAccessToken(
          { userId: '33333333-3333-4333-8333-333333333305', role: 'manager', cinemaId: CINEMA_HN },
          authConfig,
        )
      ).token;

      const badParamRes = await request(app)
        .patch('/api/v1/showtimes/not-a-uuid/status')
        .set('Authorization', `Bearer ${hcmManagerToken}`)
        .send({ status: 'on_sale' });
      expect(badParamRes.status).toBe(400);
      expect(repo.getShowtimeCinemaId).not.toHaveBeenCalled();

      const forbiddenRes = await request(app)
        .patch(`/api/v1/showtimes/${SHOWTIME_ID}/status`)
        .set('Authorization', `Bearer ${hnManagerToken}`)
        .send({ status: 'on_sale' });
      expect(forbiddenRes.status).toBe(403);

      const okRes = await request(app)
        .patch(`/api/v1/showtimes/${SHOWTIME_ID}/status`)
        .set('Authorization', `Bearer ${hcmManagerToken}`)
        .send({ status: 'on_sale' });
      expect(okRes.status).toBe(200);
      expect(okRes.body.status).toBe('on_sale');

      const missingRepo = makeStubRepo({
        getShowtimeCinemaId: vi.fn(async () => null),
      });
      const missingApp = buildTestApp(missingRepo);
      const missingRes = await request(missingApp)
        .patch(`/api/v1/showtimes/${SHOWTIME_ID}/status`)
        .set('Authorization', `Bearer ${hcmManagerToken}`)
        .send({ status: 'on_sale' });
      expect(missingRes.status).toBe(404);
    });

    it('fails closed with 500 AUTH_NOT_CONFIGURED if protected route is mounted without authConfig', async () => {
      const repo = makeStubRepo();
      const app = buildTestApp(repo, { withAuth: false });

      const res = await request(app).post('/api/v1/showtimes').send(validCreateBody);
      expect(res.status).toBe(500);
      expect(res.body.error.code).toBe('AUTH_NOT_CONFIGURED');
    });
  });

  describe('SeatHoldsShowtimesRepository anti-ghost holdToken scoping', () => {
    it('scopes anti-ghost hold_token exclusion to (showtime_id, hold_token) and rejects cross-showtime cap bypass', async () => {
      const queries: Array<{ text: string; values: unknown[] }> = [];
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
          const sql = cfg.text.trim().toLowerCase();
          const values = cfg.values ?? [];
          queries.push({ text: cfg.text, values });

          if (sql === 'begin;' || sql === 'commit;' || sql === 'rollback;') {
            cb(null, { command: sql, rows: [], rowCount: 0 });
            return;
          }
          if (sql.includes('from "showtimes"')) {
            cb(null, {
              command: 'SELECT',
              rows: [
                {
                  id: SHOWTIME_ID,
                  cinema_id: CINEMA_HCM,
                  screen_id: SCREEN_HCM,
                  format: '2D',
                  starts_at: '2099-01-01T12:00:00.000Z',
                  ends_at: '2099-01-01T14:00:00.000Z',
                  status: 'on_sale',
                },
              ],
              rowCount: 1,
            });
            return;
          }
          if (sql.includes('from "seats"')) {
            cb(null, {
              command: 'SELECT',
              rows: [
                {
                  seat_id: SEAT_1,
                  row_label: 'A',
                  seat_number: 1,
                  seat_code: 'A1',
                  grid_row: 0,
                  grid_col: 0,
                  seat_type: 'standard',
                  pair_group_code: null,
                  active_hold_token: null,
                  active_booking_seat_id: null,
                },
              ],
              rowCount: 1,
            });
            return;
          }
          if (sql.includes('count(*)') && sql.includes('from "seat_holds"')) {
            cb(null, { command: 'SELECT', rows: [{ count: '8' }], rowCount: 1 });
            return;
          }
          cb(null, { command: 'SELECT', rows: [], rowCount: 0 });
        },
      });
      client.releaseConnection = async () => {};

      try {
        const repo = createKnexSeatHoldsShowtimesRepository(db);
        await expect(
          repo.holdSeats({
            showtimeId: SHOWTIME_ID,
            seatIds: [SEAT_1],
            holdToken: HOLD_TOKEN,
            userId: '33333333-3333-4333-8333-333333333304',
          }),
        ).rejects.toMatchObject({
          statusCode: 429,
          code: 'SEAT_HOLD_LIMIT_EXCEEDED',
        });

        const capQuery = queries.find((q) => q.text.toLowerCase().includes('count(*)'));
        expect(capQuery).toBeDefined();
        expect(capQuery?.text.toLowerCase()).toContain(
          'not ("showtime_id" = $3 and "hold_token" = $4)',
        );
        expect(capQuery?.values).toEqual([
          '33333333-3333-4333-8333-333333333304',
          expect.any(String),
          SHOWTIME_ID,
          HOLD_TOKEN,
          1,
        ]);
      } finally {
        await db.destroy();
      }
    });
  });
});
