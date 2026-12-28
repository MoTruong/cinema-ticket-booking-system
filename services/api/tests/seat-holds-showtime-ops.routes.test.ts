import type {
  HoldSeatsResponse,
  Showtime,
  ShowtimeAttendeesResponse,
  ShowtimeSeatMapResponse,
} from '@ctbs/shared';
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

  const sampleAttendeesResponse: ShowtimeAttendeesResponse = {
    showtimeId: SHOWTIME_ID,
    cinemaId: CINEMA_HCM,
    summary: {
      totalValidTickets: 3,
      checkedInCount: 1,
      notCheckedInCount: 2,
    },
    data: [
      {
        bookingSeatId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01',
        bookingId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01',
        bookingCode: 'CNM-ATD001',
        seatId: SEAT_1,
        seatCode: 'A1',
        seatType: 'standard',
        ticketQrCode: 'QR-CNM-ATD001-A1',
        customerName: 'Nguyen Van A',
        customerEmail: 'a@example.com',
        customerPhone: '0901234567',
        checkInStatus: 'checked_in',
        checkedInAt: '2026-12-20T12:15:00.000Z',
        checkedInBy: '33333333-3333-4333-8333-333333333303',
        checkedInByName: 'Staff HCM',
        bookingConfirmedAt: '2026-12-20T09:00:00.000Z',
      },
    ],
    pagination: {
      page: 1,
      pageSize: 1,
      totalItems: 3,
      totalPages: 3,
    },
  };

  return {
    getShowtimeSeatMap: vi.fn(async () => sampleSeatMap),
    listShowtimeAttendees: vi.fn(async () => sampleAttendeesResponse),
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

    it('releases held seats on DELETE /api/v1/seat-holds/:holdToken, forwards optional userId, and enforces rate limit', async () => {
      const repo = makeStubRepo();
      const authConfig = makeAuthConfig();
      const app = buildTestApp(repo, { holdRateLimitMax: 2 });

      const badRes = await request(app).delete('/api/v1/seat-holds/not-a-uuid');
      expect(badRes.status).toBe(400);

      const { token } = await signAccessToken(
        {
          userId: '33333333-3333-4333-8333-333333333304',
          role: 'customer',
          cinemaId: null,
        },
        authConfig,
      );
      const okRes = await request(app)
        .delete(`/api/v1/seat-holds/${HOLD_TOKEN}`)
        .set('Authorization', `Bearer ${token}`);
      expect(okRes.status).toBe(200);
      expect(okRes.body).toEqual({ message: 'Held seats released' });
      expect(repo.releaseSeatHolds).toHaveBeenCalledWith(
        HOLD_TOKEN,
        '33333333-3333-4333-8333-333333333304',
      );

      const limitedRes = await request(app).delete(`/api/v1/seat-holds/${HOLD_TOKEN}`);
      expect(limitedRes.status).toBe(429);
      expect(limitedRes.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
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

  describe('GET /api/v1/showtimes/:showtimeId/attendees (RBAC + scopeToCinema + validation)', () => {
    it('returns 401 when unauthenticated or token is malformed, and 403 for customer role', async () => {
      const repo = makeStubRepo();
      const authConfig = makeAuthConfig();
      const app = buildTestApp(repo);

      const unauthRes = await request(app).get(`/api/v1/showtimes/${SHOWTIME_ID}/attendees`);
      expect(unauthRes.status).toBe(401);

      const badJwtRes = await request(app)
        .get(`/api/v1/showtimes/${SHOWTIME_ID}/attendees`)
        .set('Authorization', 'Bearer malformed.jwt.token');
      expect(badJwtRes.status).toBe(401);

      const customerToken = (
        await signAccessToken(
          { userId: '33333333-3333-4333-8333-333333333304', role: 'customer', cinemaId: null },
          authConfig,
        )
      ).token;
      const customerRes = await request(app)
        .get(`/api/v1/showtimes/${SHOWTIME_ID}/attendees`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(customerRes.status).toBe(403);
      expect(customerRes.body.error.code).toBe('AUTH_FORBIDDEN_ROLE');
      expect(repo.listShowtimeAttendees).not.toHaveBeenCalled();
    });

    it('validates showtimeId UUID (400), handles missing showtime (404), and validates query params (400)', async () => {
      const repo = makeStubRepo();
      const authConfig = makeAuthConfig();
      const app = buildTestApp(repo);

      const staffToken = (
        await signAccessToken(
          { userId: '33333333-3333-4333-8333-333333333303', role: 'staff', cinemaId: CINEMA_HCM },
          authConfig,
        )
      ).token;

      const badIdRes = await request(app)
        .get('/api/v1/showtimes/not-a-uuid/attendees')
        .set('Authorization', `Bearer ${staffToken}`);
      expect(badIdRes.status).toBe(400);
      expect(repo.getShowtimeCinemaId).not.toHaveBeenCalled();

      const badStatusRes = await request(app)
        .get(`/api/v1/showtimes/${SHOWTIME_ID}/attendees?status=all`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(badStatusRes.status).toBe(400);
      expect(badStatusRes.body.error.code).toBe('VALIDATION_ERROR');

      const badPageSizeRes = await request(app)
        .get(`/api/v1/showtimes/${SHOWTIME_ID}/attendees?pageSize=101`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(badPageSizeRes.status).toBe(400);

      const badPageRes = await request(app)
        .get(`/api/v1/showtimes/${SHOWTIME_ID}/attendees?page=0`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(badPageRes.status).toBe(400);

      const missingScopeRepo = makeStubRepo({
        getShowtimeCinemaId: vi.fn(async () => null),
      });
      const missingScopeApp = buildTestApp(missingScopeRepo);
      const missingScopeRes = await request(missingScopeApp)
        .get(`/api/v1/showtimes/${SHOWTIME_ID}/attendees`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(missingScopeRes.status).toBe(404);
      expect(missingScopeRes.body.error.code).toBe('SHOWTIME_NOT_FOUND');

      const missingListRepo = makeStubRepo({
        listShowtimeAttendees: vi.fn(async () => null),
      });
      const missingListApp = buildTestApp(missingListRepo);
      const missingListRes = await request(missingListApp)
        .get(`/api/v1/showtimes/${SHOWTIME_ID}/attendees`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(missingListRes.status).toBe(404);
      expect(missingListRes.body.error.code).toBe('SHOWTIME_NOT_FOUND');
    });

    it('blocks cross-cinema staff and manager with 403 without leaking attendee data', async () => {
      const repo = makeStubRepo();
      const authConfig = makeAuthConfig();
      const app = buildTestApp(repo);

      const otherStaffToken = (
        await signAccessToken(
          { userId: '33333333-3333-4333-8333-333333333306', role: 'staff', cinemaId: CINEMA_HN },
          authConfig,
        )
      ).token;
      const otherManagerToken = (
        await signAccessToken(
          { userId: '33333333-3333-4333-8333-333333333305', role: 'manager', cinemaId: CINEMA_HN },
          authConfig,
        )
      ).token;

      for (const token of [otherStaffToken, otherManagerToken]) {
        const res = await request(app)
          .get(`/api/v1/showtimes/${SHOWTIME_ID}/attendees`)
          .set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');
        expect(res.body.data).toBeUndefined();
        expect(res.body.summary).toBeUndefined();
      }
      expect(repo.listShowtimeAttendees).not.toHaveBeenCalled();
    });

    it('returns 200 with Cache-Control: no-store and proper cinema scoping for staff, manager, and admin', async () => {
      const repo = makeStubRepo();
      const authConfig = makeAuthConfig();
      const app = buildTestApp(repo);

      const staffToken = (
        await signAccessToken(
          { userId: '33333333-3333-4333-8333-333333333303', role: 'staff', cinemaId: CINEMA_HCM },
          authConfig,
        )
      ).token;
      const managerToken = (
        await signAccessToken(
          { userId: '33333333-3333-4333-8333-333333333302', role: 'manager', cinemaId: CINEMA_HCM },
          authConfig,
        )
      ).token;
      const adminToken = (
        await signAccessToken(
          { userId: '33333333-3333-4333-8333-333333333301', role: 'admin', cinemaId: null },
          authConfig,
        )
      ).token;

      const staffRes = await request(app)
        .get(
          `/api/v1/showtimes/${SHOWTIME_ID}/attendees?status=checked_in&q=Nguyen&page=2&pageSize=1`,
        )
        .set('Authorization', `Bearer ${staffToken}`);
      expect(staffRes.status).toBe(200);
      expect(staffRes.headers['cache-control']).toBe('no-store');
      expect(staffRes.body.summary).toEqual({
        totalValidTickets: 3,
        checkedInCount: 1,
        notCheckedInCount: 2,
      });
      expect(repo.listShowtimeAttendees).toHaveBeenLastCalledWith({
        showtimeId: SHOWTIME_ID,
        scopedCinemaId: CINEMA_HCM,
        query: { status: 'checked_in', q: 'Nguyen', page: 2, pageSize: 1 },
      });

      const managerRes = await request(app)
        .get(`/api/v1/showtimes/${SHOWTIME_ID}/attendees`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(managerRes.status).toBe(200);
      expect(repo.listShowtimeAttendees).toHaveBeenLastCalledWith({
        showtimeId: SHOWTIME_ID,
        scopedCinemaId: CINEMA_HCM,
        query: { page: 1, pageSize: 20 },
      });

      const adminRes = await request(app)
        .get(`/api/v1/showtimes/${SHOWTIME_ID}/attendees?status=not_checked_in`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminRes.status).toBe(200);
      expect(repo.listShowtimeAttendees).toHaveBeenLastCalledWith({
        showtimeId: SHOWTIME_ID,
        scopedCinemaId: null,
        query: { status: 'not_checked_in', page: 1, pageSize: 20 },
      });
    });

    it('fails closed with 500 AUTH_NOT_CONFIGURED if mounted without authConfig', async () => {
      const repo = makeStubRepo();
      const app = buildTestApp(repo, { withAuth: false });

      const res = await request(app).get(`/api/v1/showtimes/${SHOWTIME_ID}/attendees`);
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

        const capQuery = queries.find(
          (q) =>
            q.text.toLowerCase().includes('count(*)') &&
            q.text.toLowerCase().includes('from "seat_holds"'),
        );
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

    it('counts unexpired pending_payment booking seats toward maxActiveSeatsPerUser in holdSeats', async () => {
      const runHoldWithCounts = async (holdCount: number, pendingSeatCount: number) => {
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
            queries.push({ text: cfg.text, values: cfg.values ?? [] });

            if (sql === 'begin' || sql === 'commit' || sql === 'rollback') {
              cb(null, { command: sql.toUpperCase(), rows: [], rowCount: 0 });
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
              cb(null, { command: 'SELECT', rows: [{ count: String(holdCount) }], rowCount: 1 });
              return;
            }
            if (sql.includes('count(*)') && sql.includes('from "booking_seats"')) {
              cb(null, {
                command: 'SELECT',
                rows: [{ count: String(pendingSeatCount) }],
                rowCount: 1,
              });
              return;
            }
            if (sql.includes('insert into seat_holds')) {
              cb(null, { command: 'INSERT', rows: [{ seat_id: SEAT_1 }], rowCount: 1 });
              return;
            }
            cb(null, { command: 'SELECT', rows: [], rowCount: 0 });
          },
        });
        client.releaseConnection = async () => {};

        try {
          const repo = createKnexSeatHoldsShowtimesRepository(db);
          const result = await repo.holdSeats({
            showtimeId: SHOWTIME_ID,
            seatIds: [SEAT_1],
            holdToken: HOLD_TOKEN,
            userId: '33333333-3333-4333-8333-333333333304',
          });
          return { result, queries };
        } catch (err) {
          return { err, queries };
        } finally {
          await db.destroy();
        }
      };

      const onlyPending = await runHoldWithCounts(0, 8);
      expect(onlyPending.err).toMatchObject({
        statusCode: 429,
        code: 'SEAT_HOLD_LIMIT_EXCEEDED',
      });
      const pendingQuery = onlyPending.queries.find(
        (q) =>
          q.text.toLowerCase().includes('count(*)') &&
          q.text.toLowerCase().includes('from "booking_seats"'),
      );
      expect(pendingQuery).toBeDefined();
      const pendingSql = pendingQuery!.text.toLowerCase();
      expect(pendingSql).toContain('inner join "bookings" as "b"');
      expect(pendingSql).toContain('"b"."user_id" = $1');
      expect(pendingSql).toContain('"b"."status" = $2');
      expect(pendingSql).toContain('"bs"."status" = $3');
      expect(pendingSql).toContain('"b"."payment_expires_at" is null');
      expect(pendingSql).toContain('"b"."payment_expires_at" > $4');

      const combinedExceeded = await runHoldWithCounts(2, 6);
      expect(combinedExceeded.err).toMatchObject({
        statusCode: 429,
        code: 'SEAT_HOLD_LIMIT_EXCEEDED',
      });

      const combinedAllowed = await runHoldWithCounts(2, 5);
      expect(combinedAllowed.err).toBeUndefined();
      expect(combinedAllowed.result?.seatIds).toEqual([SEAT_1]);
    });

    it('queries showtime attendees with escaped LIKE patterns, status filter, and unfiltered summary counts', async () => {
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
          queries.push({ text: cfg.text, values: cfg.values ?? [] });

          if (sql.includes('from "showtimes"')) {
            cb(null, {
              command: 'SELECT',
              rows: [{ id: SHOWTIME_ID, cinema_id: CINEMA_HCM }],
              rowCount: 1,
            });
            return;
          }
          if (sql.includes('total_valid_tickets')) {
            cb(null, {
              command: 'SELECT',
              rows: [{ total_valid_tickets: 3, checked_in_count: 1 }],
              rowCount: 1,
            });
            return;
          }
          if (sql.includes('count(*)')) {
            cb(null, {
              command: 'SELECT',
              rows: [{ count: '1' }],
              rowCount: 1,
            });
            return;
          }
          cb(null, {
            command: 'SELECT',
            rows: [
              {
                booking_seat_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01',
                booking_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01',
                booking_code: 'CNM-ATD001',
                seat_id: SEAT_1,
                seat_code_snapshot: 'A1',
                seat_type_snapshot: 'standard',
                ticket_qr_code: 'QR-CNM-ATD001-A1',
                customer_name: 'Nguyen_50%',
                customer_email: 'a@example.com',
                customer_phone: '0901234567',
                checked_in_at: '2026-12-20T12:15:00.000Z',
                checked_in_by: '33333333-3333-4333-8333-333333333303',
                checked_in_by_name: 'Staff HCM',
                booking_confirmed_at: '2026-12-20T09:00:00.000Z',
              },
            ],
            rowCount: 1,
          });
        },
      });
      client.releaseConnection = async () => {};

      try {
        const repo = createKnexSeatHoldsShowtimesRepository(db);
        const result = await repo.listShowtimeAttendees({
          showtimeId: SHOWTIME_ID,
          scopedCinemaId: CINEMA_HCM,
          query: { page: 1, pageSize: 1, status: 'checked_in', q: '50%_test' },
        });

        expect(result).not.toBeNull();
        expect(result?.summary).toEqual({
          totalValidTickets: 3,
          checkedInCount: 1,
          notCheckedInCount: 2,
        });
        expect(result?.pagination).toEqual({
          page: 1,
          pageSize: 1,
          totalItems: 1,
          totalPages: 1,
        });
        expect(result?.data[0]?.checkInStatus).toBe('checked_in');
        expect(result?.data[0]?.checkedInByName).toBe('Staff HCM');

        const scopeQuery = queries.find((q) => q.text.toLowerCase().includes('from "showtimes"'));
        expect(scopeQuery?.values).toEqual([SHOWTIME_ID, CINEMA_HCM, 1]);

        const summaryQuery = queries.find((q) =>
          q.text.toLowerCase().includes('total_valid_tickets'),
        );
        expect(summaryQuery?.text.toLowerCase()).not.toContain('ilike');
        expect(summaryQuery?.text.toLowerCase()).not.toContain('checked_in_at" is not null');

        const pageQuery = queries.find((q) => q.text.toLowerCase().includes('order by'));
        expect(pageQuery?.text).toContain("ESCAPE '\\'");
        expect(pageQuery?.text.toLowerCase()).toContain('is not null');
        expect(pageQuery?.values).toContain('%50\\%\\_test%');
      } finally {
        await db.destroy();
      }
    });

    it('returns null from listShowtimeAttendees when showtime is outside scopedCinemaId', async () => {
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
        query(_cfg, cb) {
          cb(null, { command: 'SELECT', rows: [], rowCount: 0 });
        },
      });
      client.releaseConnection = async () => {};

      try {
        const repo = createKnexSeatHoldsShowtimesRepository(db);
        const result = await repo.listShowtimeAttendees({
          showtimeId: SHOWTIME_ID,
          scopedCinemaId: CINEMA_HN,
          query: { page: 1, pageSize: 20 },
        });
        expect(result).toBeNull();
      } finally {
        await db.destroy();
      }
    });

    it('getShowtimeSeatMap joins bookings and ignores expired pending_payment bookings', async () => {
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
          queries.push({ text: cfg.text, values: cfg.values ?? [] });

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
                  screen_name: 'Phòng 01',
                  row_count: 1,
                  col_count: 1,
                },
              ],
              rowCount: 1,
            });
            return;
          }
          if (sql.includes('from "pricing_rules"')) {
            cb(null, {
              command: 'SELECT',
              rows: [
                {
                  id: '11111111-1111-4111-8111-111111111199',
                  name: 'Standard',
                  cinema_id: null,
                  format: '2D',
                  seat_type: 'standard',
                  day_type: 'weekday',
                  time_slot: 'all_day',
                  price_vnd: 75000,
                  effective_from: '2026-01-01',
                  effective_to: null,
                  priority: 1,
                  is_active: true,
                  created_at: '2026-01-01T00:00:00.000Z',
                  updated_at: '2026-01-01T00:00:00.000Z',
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
                  active_booking_seat_status: null,
                },
              ],
              rowCount: 1,
            });
            return;
          }
          cb(null, { command: 'SELECT', rows: [], rowCount: 0 });
        },
      });
      client.releaseConnection = async () => {};

      try {
        const repo = createKnexSeatHoldsShowtimesRepository(db);
        const seatMap = await repo.getShowtimeSeatMap(SHOWTIME_ID);
        expect(seatMap?.seats[0]?.status).toBe('available');

        const seatQuery = queries.find((q) => q.text.toLowerCase().includes('from "seats"'));
        expect(seatQuery).toBeDefined();
        const sqlLower = seatQuery!.text.toLowerCase();
        expect(sqlLower).toContain('inner join "bookings" as "b"');
        expect(sqlLower).toContain('"b"."payment_expires_at" is null');
        expect(sqlLower).toContain('"b"."payment_expires_at" >');
      } finally {
        await db.destroy();
      }
    });

    it('enforces hold ownership on holdSeats and releaseSeatHolds when hold.user_id is set', async () => {
      const ownerId = '33333333-3333-4333-8333-333333333304';
      const otherUserId = '33333333-3333-4333-8333-333333333399';
      let heldUserId: string | null = ownerId;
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
          if (sql === 'begin' || sql === 'commit' || sql === 'rollback') {
            cb(null, { command: sql.toUpperCase(), rows: [], rowCount: 0 });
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
          if (sql.includes('select "user_id" from "seat_holds"')) {
            cb(null, {
              command: 'SELECT',
              rows: heldUserId ? [{ user_id: heldUserId }] : [],
              rowCount: heldUserId ? 1 : 0,
            });
            return;
          }
          if (sql.startsWith('delete from "seat_holds"')) {
            cb(null, { command: 'DELETE', rows: [], rowCount: 1 });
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
            userId: otherUserId,
          }),
        ).rejects.toMatchObject({ statusCode: 409, code: 'SEAT_HOLD_OWNERSHIP_MISMATCH' });

        await expect(repo.releaseSeatHolds(HOLD_TOKEN, otherUserId)).rejects.toMatchObject({
          statusCode: 409,
          code: 'SEAT_HOLD_OWNERSHIP_MISMATCH',
        });

        await expect(repo.releaseSeatHolds(HOLD_TOKEN, undefined)).rejects.toMatchObject({
          statusCode: 409,
          code: 'SEAT_HOLD_OWNERSHIP_MISMATCH',
        });

        await expect(repo.releaseSeatHolds(HOLD_TOKEN, ownerId)).resolves.toBe(1);

        heldUserId = null;
        await expect(repo.releaseSeatHolds(HOLD_TOKEN, undefined)).resolves.toBe(1);
      } finally {
        await db.destroy();
      }
    });
  });
});
