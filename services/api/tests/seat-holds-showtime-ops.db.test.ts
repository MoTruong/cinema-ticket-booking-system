import type { Express } from 'express';
import type { Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadAuthConfig, signAccessToken, type AuthConfig } from '../src/auth/index.js';
import { parseApiEnv } from '../src/config/env.js';
import { createDbClient } from '../src/db/client.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import { createLogger } from '../src/lib/logger.js';

const hasTestDatabase = Boolean(process.env.API_TEST_DATABASE_URL?.trim());

const TEST_SECRET = '0123456789abcdef0123456789abcdef-cinema-secret';
const UNKNOWN_UUID = '99999999-9999-4999-8999-999999999999';

const TEST_IDS = {
  showtime: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01',
  cancelledOverlapShowtime: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02',
  pastShowtime: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb03',
  pricingOverride: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb04',
  booking: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb05',
  bookingSeat: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb06',
  expiredHoldToken: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb07',
  attendeesShowtimeCinema1: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb11',
  attendeesShowtimeCinema2: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb12',
  attBookingConfirmed1: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb21',
  attBookingConfirmed2: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb22',
  attBookingPending: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb23',
  attBookingCancelled: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb24',
  attBookingCinema2: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb25',
} as const;

describe.skipIf(!hasTestDatabase)(
  'Seat Map, Atomic Seat Holds & Showtime Ops (PostgreSQL 17 integration)',
  () => {
    let db: Knex;
    let app: Express;
    let authConfig: AuthConfig;
    let adminToken: string;
    let managerLangDaiHocToken: string;
    let staffLangDaiHocToken: string;
    let managerTanPhuToken: string;
    let staffTanPhuToken: string;
    let customerToken: string;
    let seatIdsByCode: Map<string, string>;
    let tanPhuSeatIdsByCode: Map<string, string>;

    const createdShowtimeIds: string[] = [];

    const attendeeBookingIds = [
      TEST_IDS.attBookingConfirmed1,
      TEST_IDS.attBookingConfirmed2,
      TEST_IDS.attBookingPending,
      TEST_IDS.attBookingCancelled,
      TEST_IDS.attBookingCinema2,
    ];
    const attendeeShowtimeIds = [
      TEST_IDS.attendeesShowtimeCinema1,
      TEST_IDS.attendeesShowtimeCinema2,
    ];

    beforeAll(async () => {
      if (!process.env.SEED_DEMO_PASSWORD) {
        process.env.SEED_DEMO_PASSWORD = 'TestDemoPassword123!';
      }

      db = createDbClient('test');
      await db.migrate.latest();
      await db.seed.run();

      // Clean up any leftover fixtures from an interrupted run
      await db('seat_holds')
        .whereIn('showtime_id', [
          TEST_IDS.showtime,
          TEST_IDS.cancelledOverlapShowtime,
          TEST_IDS.pastShowtime,
        ])
        .del();
      await db('booking_seats').whereIn('booking_id', attendeeBookingIds).del();
      await db('bookings').whereIn('id', attendeeBookingIds).del();
      await db('booking_seats').where('id', TEST_IDS.bookingSeat).del();
      await db('bookings').where('id', TEST_IDS.booking).del();
      await db('showtimes')
        .whereIn('id', [
          TEST_IDS.showtime,
          TEST_IDS.cancelledOverlapShowtime,
          TEST_IDS.pastShowtime,
          ...attendeeShowtimeIds,
        ])
        .del();
      await db('pricing_rules').where('id', TEST_IDS.pricingOverride).del();

      const seatRows = await db<{ id: string; seat_code: string }>('seats')
        .select('id', 'seat_code')
        .where('screen_id', SEED_IDS.screens.langDaiHocRoom1);
      seatIdsByCode = new Map(seatRows.map((row) => [row.seat_code, row.id]));

      const tanPhuSeatRows = await db<{ id: string; seat_code: string }>('seats')
        .select('id', 'seat_code')
        .where('screen_id', SEED_IDS.screens.tanPhuRoom1);
      tanPhuSeatIdsByCode = new Map(tanPhuSeatRows.map((row) => [row.seat_code, row.id]));

      // Future weekday morning showtime in AURA Làng Đại Học Room 1 (2027-06-14 is a Monday)
      await db('showtimes').insert([
        {
          id: TEST_IDS.showtime,
          movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: '2027-06-14T09:30:00+07:00',
          ends_at: '2027-06-14T12:00:00+07:00',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
        {
          id: TEST_IDS.cancelledOverlapShowtime,
          movie_id: SEED_IDS.movies.meMin,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: '2027-06-15T14:00:00+07:00',
          ends_at: '2027-06-15T16:30:00+07:00',
          status: 'cancelled',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
        {
          id: TEST_IDS.pastShowtime,
          movie_id: SEED_IDS.movies.meMin,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: '2026-01-10T09:00:00+07:00',
          ends_at: '2026-01-10T11:30:00+07:00',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
      ]);

      await db('pricing_rules').insert({
        id: TEST_IDS.pricingOverride,
        name: 'AURA Làng Đại Học Morning 2D Standard Promo',
        cinema_id: SEED_IDS.cinemas.langDaiHoc,
        format: '2D',
        seat_type: 'standard',
        day_type: 'weekday',
        time_slot: 'morning',
        price_vnd: 58000,
        effective_from: '2026-01-01',
        effective_to: null,
        priority: 50,
        is_active: true,
      });

      // Book seat C1 on TEST_IDS.showtime
      const seatC1Id = seatIdsByCode.get('C1')!;
      await db('bookings').insert({
        id: TEST_IDS.booking,
        booking_code: 'CNM-TST001',
        showtime_id: TEST_IDS.showtime,
        cinema_id: SEED_IDS.cinemas.langDaiHoc,
        user_id: SEED_IDS.users.customer,
        customer_name: 'Test Customer',
        customer_email: 'test@example.com',
        customer_phone: '0901234567',
        status: 'confirmed',
        seats_total_vnd: 58000,
        concessions_total_vnd: 0,
        total_amount_vnd: 58000,
      });
      await db('booking_seats').insert({
        id: TEST_IDS.bookingSeat,
        booking_id: TEST_IDS.booking,
        showtime_id: TEST_IDS.showtime,
        seat_id: seatC1Id,
        seat_code_snapshot: 'C1',
        seat_type_snapshot: 'standard',
        unit_price_vnd: 58000,
        status: 'confirmed',
        ticket_qr_code: 'QR-CNM-TST001-C1',
      });

      // Insert an already-expired hold on A1 to test takeover & availability
      await db('seat_holds').insert({
        showtime_id: TEST_IDS.showtime,
        seat_id: seatIdsByCode.get('A1')!,
        hold_token: TEST_IDS.expiredHoldToken,
        expires_at: new Date(Date.now() - 60_000).toISOString(),
      });

      authConfig = loadAuthConfig({
        NODE_ENV: 'test',
        JWT_SECRET: TEST_SECRET,
        JWT_ISSUER: 'cinema-ticket-booking-system',
        JWT_AUDIENCE: 'cinema-ticket-booking-web',
        CORS_ORIGIN: 'http://localhost:5173',
      });

      adminToken = (
        await signAccessToken(
          { userId: SEED_IDS.users.admin, role: 'admin', cinemaId: null },
          authConfig,
        )
      ).token;
      managerLangDaiHocToken = (
        await signAccessToken(
          {
            userId: SEED_IDS.users.managerLangDaiHoc,
            role: 'manager',
            cinemaId: SEED_IDS.cinemas.langDaiHoc,
          },
          authConfig,
        )
      ).token;
      staffLangDaiHocToken = (
        await signAccessToken(
          {
            userId: SEED_IDS.users.staffLangDaiHoc,
            role: 'staff',
            cinemaId: SEED_IDS.cinemas.langDaiHoc,
          },
          authConfig,
        )
      ).token;
      managerTanPhuToken = (
        await signAccessToken(
          {
            userId: SEED_IDS.users.managerTanPhu,
            role: 'manager',
            cinemaId: SEED_IDS.cinemas.tanPhu,
          },
          authConfig,
        )
      ).token;
      staffTanPhuToken = (
        await signAccessToken(
          {
            userId: SEED_IDS.users.staffTanPhu,
            role: 'staff',
            cinemaId: SEED_IDS.cinemas.tanPhu,
          },
          authConfig,
        )
      ).token;
      customerToken = (
        await signAccessToken(
          { userId: SEED_IDS.users.customer, role: 'customer', cinemaId: null },
          authConfig,
        )
      ).token;

      const env = parseApiEnv({
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        CORS_ORIGIN: 'http://localhost:5173',
        RATE_LIMIT_MAX: '500',
      });
      const logger = createLogger({ level: 'silent' });
      app = createApp({
        env,
        authConfig,
        logger,
        database: db,
        seatHoldPolicy: {
          holdTtlSeconds: 600,
          rateLimitWindowMs: 60_000,
          rateLimitMax: 200,
          maxActiveSeatsPerUser: 8,
          maxActiveSeatsPerIp: 16,
        },
      });
    }, 30_000);

    afterAll(async () => {
      if (db) {
        await db('seat_holds')
          .whereIn('showtime_id', [
            TEST_IDS.showtime,
            TEST_IDS.cancelledOverlapShowtime,
            TEST_IDS.pastShowtime,
            ...createdShowtimeIds,
          ])
          .del();
        await db('booking_seats').whereIn('booking_id', attendeeBookingIds).del();
        await db('bookings').whereIn('id', attendeeBookingIds).del();
        await db('booking_seats').where('id', TEST_IDS.bookingSeat).del();
        await db('bookings').where('id', TEST_IDS.booking).del();
        await db('showtimes')
          .whereIn('id', [
            TEST_IDS.showtime,
            TEST_IDS.cancelledOverlapShowtime,
            TEST_IDS.pastShowtime,
            ...attendeeShowtimeIds,
            ...createdShowtimeIds,
          ])
          .del();
        await db('pricing_rules').where('id', TEST_IDS.pricingOverride).del();
        await db.destroy();
      }
    });

    it('serves GET /showtimes/:id/seats in < 100ms with accurate statuses, expired-hold cleanup, and VND pricing', async () => {
      // Warm up connection pool once before timing assertion
      await request(app).get(`/api/v1/showtimes/${TEST_IDS.showtime}/seats`);

      const startedAt = performance.now();
      const res = await request(app).get(`/api/v1/showtimes/${TEST_IDS.showtime}/seats`);
      const elapsedMs = performance.now() - startedAt;

      expect(res.status).toBe(200);
      expect(elapsedMs).toBeLessThan(100);
      expect(res.body.seats).toHaveLength(96);

      const seatA1 = res.body.seats.find((s: { seatCode: string }) => s.seatCode === 'A1');
      const seatC1 = res.body.seats.find((s: { seatCode: string }) => s.seatCode === 'C1');
      const seatD1 = res.body.seats.find((s: { seatCode: string }) => s.seatCode === 'D1');
      const seatH1 = res.body.seats.find((s: { seatCode: string }) => s.seatCode === 'H1');

      // Expired hold on A1 must read as available and use the cinema morning override price (58,000)
      expect(seatA1.status).toBe('available');
      expect(seatA1.priceVnd).toBe(58000);
      expect(seatC1.status).toBe('booked');
      expect(seatD1.priceVnd).toBe(95000);
      expect(seatH1.priceVnd).toBe(105000);
    });

    it('holds seats atomically, prevents double-holds under concurrency, supports updating selection, and releases on DELETE', async () => {
      const a1 = seatIdsByCode.get('A1')!;
      const a2 = seatIdsByCode.get('A2')!;
      const a3 = seatIdsByCode.get('A3')!;

      // Concurrent attempt to hold A1 (expired hold) + A2
      const [res1, res2] = await Promise.all([
        request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({ showtimeId: TEST_IDS.showtime, seatIds: [a1, a2] }),
        request(app)
          .post('/api/v1/seat-holds')
          .send({ showtimeId: TEST_IDS.showtime, seatIds: [a1, a2] }),
      ]);

      const statuses = [res1.status, res2.status].sort();
      expect(statuses).toEqual([200, 409]);

      const winnerRes = res1.status === 200 ? res1 : res2;
      const holdToken: string = winnerRes.body.holdToken;
      const originalExpiresAt: string = winnerRes.body.expiresAt;

      // Seat map with holdToken shows heldByCurrentSession=true for A1/A2
      const mapRes = await request(app).get(
        `/api/v1/showtimes/${TEST_IDS.showtime}/seats?holdToken=${holdToken}`,
      );
      expect(mapRes.status).toBe(200);
      const seatA1Map = mapRes.body.seats.find((s: { seatCode: string }) => s.seatCode === 'A1');
      expect(seatA1Map.status).toBe('held');
      expect(seatA1Map.heldByCurrentSession).toBe(true);

      // Update selection with the same holdToken (drop A1, keep A2+A3 -> Wait: dropping A1 leaves A1 orphan! Select [A1, A2, A3] instead, then narrow to [A1, A2])
      const expandRes = await request(app)
        .post('/api/v1/seat-holds')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ showtimeId: TEST_IDS.showtime, seatIds: [a1, a2, a3], holdToken });
      expect(expandRes.status).toBe(200);
      expect(expandRes.body.expiresAt).toBe(originalExpiresAt);

      const narrowRes = await request(app)
        .post('/api/v1/seat-holds')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ showtimeId: TEST_IDS.showtime, seatIds: [a1, a2], holdToken });
      expect(narrowRes.status).toBe(200);

      // A3 should now be released and available
      const afterNarrowMap = await request(app).get(`/api/v1/showtimes/${TEST_IDS.showtime}/seats`);
      const seatA3Map = afterNarrowMap.body.seats.find(
        (s: { seatCode: string }) => s.seatCode === 'A3',
      );
      expect(seatA3Map.status).toBe('available');

      // Unauthenticated DELETE cannot release another customer's owned hold
      const unauthDelRes = await request(app).delete(`/api/v1/seat-holds/${holdToken}`);
      expect(unauthDelRes.status).toBe(409);
      expect(unauthDelRes.body.error.code).toBe('SEAT_HOLD_OWNERSHIP_MISMATCH');

      // Release all holds via DELETE as the owning customer
      const delRes = await request(app)
        .delete(`/api/v1/seat-holds/${holdToken}`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(delRes.status).toBe(200);

      const afterDelMap = await request(app).get(`/api/v1/showtimes/${TEST_IDS.showtime}/seats`);
      const seatA1AfterDel = afterDelMap.body.seats.find(
        (s: { seatCode: string }) => s.seatCode === 'A1',
      );
      expect(seatA1AfterDel.status).toBe('available');
    });

    it('rejects orphan seats (422), incomplete couple pairs (422), booked seats (409), and started showtimes (409)', async () => {
      const a2 = seatIdsByCode.get('A2')!;
      const c1 = seatIdsByCode.get('C1')!;
      const c2 = seatIdsByCode.get('C2')!;
      const h1 = seatIdsByCode.get('H1')!;
      const a1 = seatIdsByCode.get('A1')!;

      const orphanRes = await request(app)
        .post('/api/v1/seat-holds')
        .send({ showtimeId: TEST_IDS.showtime, seatIds: [a2] });
      expect(orphanRes.status).toBe(422);
      expect(orphanRes.body.error.code).toBe('ORPHAN_SEAT_VIOLATION');

      const coupleRes = await request(app)
        .post('/api/v1/seat-holds')
        .send({ showtimeId: TEST_IDS.showtime, seatIds: [h1] });
      expect(coupleRes.status).toBe(422);
      expect(coupleRes.body.error.code).toBe('INCOMPLETE_COUPLE_SEAT');

      const bookedRes = await request(app)
        .post('/api/v1/seat-holds')
        .send({ showtimeId: TEST_IDS.showtime, seatIds: [c1, c2] });
      expect(bookedRes.status).toBe(409);
      expect(bookedRes.body.error.code).toBe('SEAT_ALREADY_HELD');

      const pastRes = await request(app)
        .post('/api/v1/seat-holds')
        .send({ showtimeId: TEST_IDS.pastShowtime, seatIds: [a1] });
      expect(pastRes.status).toBe(409);
      expect(pastRes.body.error.code).toBe('SHOWTIME_ALREADY_STARTED');
    });

    it('schedules non-overlapping showtimes, rejects overlaps (409), enforces scopeToCinema, and transitions lifecycle statuses', async () => {
      // Cross-cinema manager forbidden (403)
      const forbiddenCreate = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${managerTanPhuToken}`)
        .send({
          movieId: SEED_IDS.movies.traiGiamHanhPhuc,
          cinemaId: SEED_IDS.cinemas.langDaiHoc,
          screenId: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          startsAt: '2027-06-15T14:00:00+07:00',
          endsAt: '2027-06-15T16:30:00+07:00',
        });
      expect(forbiddenCreate.status).toBe(403);

      // Unsupported format (IMAX on Room 1 which only supports 2D/3D)
      const badFormat = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${managerLangDaiHocToken}`)
        .send({
          movieId: SEED_IDS.movies.traiGiamHanhPhuc,
          cinemaId: SEED_IDS.cinemas.langDaiHoc,
          screenId: SEED_IDS.screens.langDaiHocRoom1,
          format: 'IMAX',
          startsAt: '2027-06-15T14:00:00+07:00',
          endsAt: '2027-06-15T16:30:00+07:00',
        });
      expect(badFormat.status).toBe(400);

      // Overlaps a CANCELLED showtime -> allowed (201)
      const createRes = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${managerLangDaiHocToken}`)
        .send({
          movieId: SEED_IDS.movies.traiGiamHanhPhuc,
          cinemaId: SEED_IDS.cinemas.langDaiHoc,
          screenId: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          startsAt: '2027-06-15T14:00:00+07:00',
          endsAt: '2027-06-15T16:30:00+07:00',
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.status).toBe('draft');
      const createdId: string = createRes.body.id;
      createdShowtimeIds.push(createdId);

      // Overlapping active showtime -> 409
      const overlapRes = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          movieId: SEED_IDS.movies.meMin,
          cinemaId: SEED_IDS.cinemas.langDaiHoc,
          screenId: SEED_IDS.screens.langDaiHocRoom1,
          format: '3D',
          startsAt: '2027-06-15T15:30:00+07:00',
          endsAt: '2027-06-15T18:00:00+07:00',
        });
      expect(overlapRes.status).toBe(409);
      expect(overlapRes.body.error.code).toBe('SHOWTIME_OVERLAP');

      // Adjacent non-overlapping showtime (starts exactly at 16:30) -> 201
      const adjacentRes = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          movieId: SEED_IDS.movies.meMin,
          cinemaId: SEED_IDS.cinemas.langDaiHoc,
          screenId: SEED_IDS.screens.langDaiHocRoom1,
          format: '3D',
          startsAt: '2027-06-15T16:30:00+07:00',
          endsAt: '2027-06-15T18:45:00+07:00',
        });
      expect(adjacentRes.status).toBe(201);
      createdShowtimeIds.push(adjacentRes.body.id);

      // Invalid status transition draft -> started (400)
      const invalidTransRes = await request(app)
        .patch(`/api/v1/showtimes/${createdId}/status`)
        .set('Authorization', `Bearer ${managerLangDaiHocToken}`)
        .send({ status: 'started' });
      expect(invalidTransRes.status).toBe(400);

      // Cross-cinema manager cannot transition status (403)
      const forbiddenPatch = await request(app)
        .patch(`/api/v1/showtimes/${createdId}/status`)
        .set('Authorization', `Bearer ${managerTanPhuToken}`)
        .send({ status: 'on_sale' });
      expect(forbiddenPatch.status).toBe(403);

      // Missing showtime -> 404
      const notFoundPatch = await request(app)
        .patch(`/api/v1/showtimes/${UNKNOWN_UUID}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'on_sale' });
      expect(notFoundPatch.status).toBe(404);

      // Transition draft -> on_sale, create hold, then cancel -> clears hold
      const onSaleRes = await request(app)
        .patch(`/api/v1/showtimes/${createdId}/status`)
        .set('Authorization', `Bearer ${managerLangDaiHocToken}`)
        .send({ status: 'on_sale' });
      expect(onSaleRes.status).toBe(200);
      expect(onSaleRes.body.status).toBe('on_sale');

      const holdRes = await request(app)
        .post('/api/v1/seat-holds')
        .send({ showtimeId: createdId, seatIds: [seatIdsByCode.get('A1')!] });
      expect(holdRes.status).toBe(200);

      const cancelRes = await request(app)
        .patch(`/api/v1/showtimes/${createdId}/status`)
        .set('Authorization', `Bearer ${managerLangDaiHocToken}`)
        .send({ status: 'cancelled' });
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.status).toBe('cancelled');

      const remainingHolds = await db('seat_holds').where('showtime_id', createdId);
      expect(remainingHolds).toHaveLength(0);
    });

    it('enforces maxActiveSeatsPerUser even when reusing the same holdToken across showtimes', async () => {
      // Schedule a second showtime on the same screen at a non-overlapping slot
      const secondShowtimeRes = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${managerLangDaiHocToken}`)
        .send({
          movieId: SEED_IDS.movies.traiGiamHanhPhuc,
          cinemaId: SEED_IDS.cinemas.langDaiHoc,
          screenId: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          startsAt: '2027-06-16T09:30:00+07:00',
          endsAt: '2027-06-16T12:00:00+07:00',
        });
      expect(secondShowtimeRes.status).toBe(201);
      const secondShowtimeId: string = secondShowtimeRes.body.id;
      createdShowtimeIds.push(secondShowtimeId);

      const onSaleRes = await request(app)
        .patch(`/api/v1/showtimes/${secondShowtimeId}/status`)
        .set('Authorization', `Bearer ${managerLangDaiHocToken}`)
        .send({ status: 'on_sale' });
      expect(onSaleRes.status).toBe(200);

      const rowASeatIds = [1, 2, 3, 4, 5, 6].map((n) => seatIdsByCode.get(`A${n}`)!);
      const firstHoldRes = await request(app)
        .post('/api/v1/seat-holds')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ showtimeId: TEST_IDS.showtime, seatIds: rowASeatIds });
      expect(firstHoldRes.status).toBe(200);
      const sharedHoldToken: string = firstHoldRes.body.holdToken;

      try {
        // Attempting to hold 3 more seats on a second showtime with the same holdToken (6 + 3 = 9 > 8) must be rejected
        const crossShowtimeRes = await request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({
            showtimeId: secondShowtimeId,
            seatIds: [seatIdsByCode.get('A1')!, seatIdsByCode.get('A2')!, seatIdsByCode.get('A3')!],
            holdToken: sharedHoldToken,
          });
        expect(crossShowtimeRes.status).toBe(429);
        expect(crossShowtimeRes.body.error.code).toBe('SEAT_HOLD_LIMIT_EXCEEDED');
      } finally {
        await request(app)
          .delete(`/api/v1/seat-holds/${sharedHoldToken}`)
          .set('Authorization', `Bearer ${customerToken}`);
      }
    });

    it('lists per-seat confirmed attendees across two cinemas with pageSize=1, stable summary totals, filters, and scope enforcement', async () => {
      await db('showtimes').insert([
        {
          id: TEST_IDS.attendeesShowtimeCinema1,
          movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: '2027-06-20T19:30:00+07:00',
          ends_at: '2027-06-20T22:00:00+07:00',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
        {
          id: TEST_IDS.attendeesShowtimeCinema2,
          movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
          cinema_id: SEED_IDS.cinemas.tanPhu,
          screen_id: SEED_IDS.screens.tanPhuRoom1,
          format: '2D',
          starts_at: '2027-06-20T19:30:00+07:00',
          ends_at: '2027-06-20T22:00:00+07:00',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerTanPhu,
        },
      ]);

      await db('bookings').insert([
        {
          id: TEST_IDS.attBookingConfirmed1,
          booking_code: 'CNM-ATT101',
          showtime_id: TEST_IDS.attendeesShowtimeCinema1,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: SEED_IDS.users.customer,
          customer_name: 'Nguyen Van An 100%',
          customer_email: 'an@example.com',
          customer_phone: '0901112223',
          status: 'confirmed',
          seats_total_vnd: 150000,
          concessions_total_vnd: 0,
          total_amount_vnd: 150000,
          confirmed_at: '2027-06-20T10:00:00.000Z',
        },
        {
          id: TEST_IDS.attBookingConfirmed2,
          booking_code: 'CNM-ATT102',
          showtime_id: TEST_IDS.attendeesShowtimeCinema1,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Tran Thi Binh',
          customer_email: 'binh@example.com',
          customer_phone: '0987654321',
          status: 'confirmed',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          confirmed_at: '2027-06-20T10:05:00.000Z',
        },
        {
          id: TEST_IDS.attBookingPending,
          booking_code: 'CNM-ATTPND',
          showtime_id: TEST_IDS.attendeesShowtimeCinema1,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Pending Guest',
          customer_email: 'pending@example.com',
          customer_phone: '0909998887',
          status: 'pending_payment',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
        },
        {
          id: TEST_IDS.attBookingCancelled,
          booking_code: 'CNM-ATTCNL',
          showtime_id: TEST_IDS.attendeesShowtimeCinema1,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Cancelled Guest',
          customer_email: 'cancelled@example.com',
          customer_phone: '0907776665',
          status: 'cancelled',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          cancelled_at: '2027-06-20T10:10:00.000Z',
        },
        {
          id: TEST_IDS.attBookingCinema2,
          booking_code: 'CNM-ATT201',
          showtime_id: TEST_IDS.attendeesShowtimeCinema2,
          cinema_id: SEED_IDS.cinemas.tanPhu,
          user_id: null,
          customer_name: 'Le Tan Phu',
          customer_email: 'tanphu@example.com',
          customer_phone: '0912345678',
          status: 'confirmed',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          confirmed_at: '2027-06-20T10:15:00.000Z',
        },
      ]);

      await db('booking_seats').insert([
        {
          booking_id: TEST_IDS.attBookingConfirmed1,
          showtime_id: TEST_IDS.attendeesShowtimeCinema1,
          seat_id: seatIdsByCode.get('A1')!,
          seat_code_snapshot: 'A1',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: 'QR-CNM-ATT101-A1',
          checked_in_at: '2027-06-20T12:15:00.000Z',
          checked_in_by: SEED_IDS.users.staffLangDaiHoc,
        },
        {
          booking_id: TEST_IDS.attBookingConfirmed1,
          showtime_id: TEST_IDS.attendeesShowtimeCinema1,
          seat_id: seatIdsByCode.get('A2')!,
          seat_code_snapshot: 'A2',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: 'QR-CNM-ATT101-A2',
          checked_in_at: null,
          checked_in_by: null,
        },
        {
          booking_id: TEST_IDS.attBookingConfirmed2,
          showtime_id: TEST_IDS.attendeesShowtimeCinema1,
          seat_id: seatIdsByCode.get('B1')!,
          seat_code_snapshot: 'B1',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: 'QR-CNM-ATT102-B1',
          checked_in_at: null,
          checked_in_by: null,
        },
        {
          booking_id: TEST_IDS.attBookingPending,
          showtime_id: TEST_IDS.attendeesShowtimeCinema1,
          seat_id: seatIdsByCode.get('B2')!,
          seat_code_snapshot: 'B2',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'pending_payment',
          ticket_qr_code: null,
        },
        {
          booking_id: TEST_IDS.attBookingCancelled,
          showtime_id: TEST_IDS.attendeesShowtimeCinema1,
          seat_id: seatIdsByCode.get('B3')!,
          seat_code_snapshot: 'B3',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'cancelled',
          ticket_qr_code: null,
        },
        {
          booking_id: TEST_IDS.attBookingCinema2,
          showtime_id: TEST_IDS.attendeesShowtimeCinema2,
          seat_id: tanPhuSeatIdsByCode.get('A1')!,
          seat_code_snapshot: 'A1',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: 'QR-CNM-ATT201-A1',
        },
      ]);

      const expectedSummary = {
        totalValidTickets: 3,
        checkedInCount: 1,
        notCheckedInCount: 2,
      };

      // Warm up before timing check
      await request(app)
        .get(`/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema1}/attendees?page=1&pageSize=1`)
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`);

      // Paginate 3 confirmed seats with pageSize=1 and assert deterministic order + unchanged summary
      const seenSeatCodes: string[] = [];
      for (const page of [1, 2, 3]) {
        const startedAt = performance.now();
        const res = await request(app)
          .get(
            `/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema1}/attendees?page=${page}&pageSize=1`,
          )
          .set('Authorization', `Bearer ${staffLangDaiHocToken}`);
        const elapsedMs = performance.now() - startedAt;

        expect(res.status).toBe(200);
        expect(elapsedMs).toBeLessThan(200);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.body.summary).toEqual(expectedSummary);
        expect(res.body.pagination).toEqual({
          page,
          pageSize: 1,
          totalItems: 3,
          totalPages: 3,
        });
        expect(res.body.data).toHaveLength(1);
        seenSeatCodes.push(res.body.data[0].seatCode);

        if (page === 1) {
          expect(res.body.data[0].seatCode).toBe('A1');
          expect(res.body.data[0].checkInStatus).toBe('checked_in');
          expect(res.body.data[0].checkedInAt).toBe('2027-06-20T12:15:00.000Z');
          expect(res.body.data[0].checkedInBy).toBe(SEED_IDS.users.staffLangDaiHoc);
          expect(res.body.data[0].checkedInByName).toBeTruthy();
        } else {
          expect(res.body.data[0].checkInStatus).toBe('not_checked_in');
          expect(res.body.data[0].checkedInAt).toBeNull();
          expect(res.body.data[0].checkedInBy).toBeNull();
          expect(res.body.data[0].checkedInByName).toBeNull();
        }
      }
      expect(seenSeatCodes).toEqual(['A1', 'A2', 'B1']);

      // Filter status=checked_in keeps showtime-wide summary intact
      const checkedInRes = await request(app)
        .get(`/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema1}/attendees?status=checked_in`)
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`);
      expect(checkedInRes.status).toBe(200);
      expect(checkedInRes.body.summary).toEqual(expectedSummary);
      expect(checkedInRes.body.pagination.totalItems).toBe(1);
      expect(checkedInRes.body.data.map((r: { seatCode: string }) => r.seatCode)).toEqual(['A1']);

      // Filter status=not_checked_in with pageSize=1
      const notCheckedPage1 = await request(app)
        .get(
          `/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema1}/attendees?status=not_checked_in&pageSize=1&page=1`,
        )
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`);
      const notCheckedPage2 = await request(app)
        .get(
          `/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema1}/attendees?status=not_checked_in&pageSize=1&page=2`,
        )
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`);
      expect(notCheckedPage1.body.summary).toEqual(expectedSummary);
      expect(notCheckedPage2.body.summary).toEqual(expectedSummary);
      expect(notCheckedPage1.body.pagination).toEqual({
        page: 1,
        pageSize: 1,
        totalItems: 2,
        totalPages: 2,
      });
      expect([
        notCheckedPage1.body.data[0].seatCode,
        notCheckedPage2.body.data[0].seatCode,
      ]).toEqual(['A2', 'B1']);

      // Search by phone, booking code, QR code, and literal % wildcard
      const phoneRes = await request(app)
        .get(`/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema1}/attendees?q=654321`)
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`);
      expect(phoneRes.status).toBe(200);
      expect(phoneRes.body.summary).toEqual(expectedSummary);
      expect(phoneRes.body.data.map((r: { seatCode: string }) => r.seatCode)).toEqual(['B1']);

      const codeRes = await request(app)
        .get(`/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema1}/attendees?q=CNM-ATT102`)
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`);
      expect(codeRes.status).toBe(200);
      expect(codeRes.body.data.map((r: { seatCode: string }) => r.seatCode)).toEqual(['B1']);

      const qrRes = await request(app)
        .get(`/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema1}/attendees?q=QR-CNM-ATT101-A2`)
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`);
      expect(qrRes.status).toBe(200);
      expect(qrRes.body.data.map((r: { seatCode: string }) => r.seatCode)).toEqual(['A2']);

      const wildcardRes = await request(app)
        .get(
          `/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema1}/attendees?q=${encodeURIComponent('100%')}`,
        )
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`);
      expect(wildcardRes.status).toBe(200);
      expect(wildcardRes.body.summary).toEqual(expectedSummary);
      expect(wildcardRes.body.data.map((r: { seatCode: string }) => r.seatCode)).toEqual([
        'A1',
        'A2',
      ]);

      // Cross-cinema isolation
      for (const token of [staffTanPhuToken, managerTanPhuToken]) {
        const forbiddenRes = await request(app)
          .get(`/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema1}/attendees`)
          .set('Authorization', `Bearer ${token}`);
        expect(forbiddenRes.status).toBe(403);
        expect(forbiddenRes.body.error.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');
        expect(forbiddenRes.body.data).toBeUndefined();
      }

      const reverseForbiddenRes = await request(app)
        .get(`/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema2}/attendees`)
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`);
      expect(reverseForbiddenRes.status).toBe(403);
      expect(reverseForbiddenRes.body.error.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');

      const cinema2StaffRes = await request(app)
        .get(`/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema2}/attendees`)
        .set('Authorization', `Bearer ${staffTanPhuToken}`);
      expect(cinema2StaffRes.status).toBe(200);
      expect(cinema2StaffRes.body.summary).toEqual({
        totalValidTickets: 1,
        checkedInCount: 0,
        notCheckedInCount: 1,
      });

      const adminCinema1Res = await request(app)
        .get(`/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema1}/attendees`)
        .set('Authorization', `Bearer ${adminToken}`);
      const adminCinema2Res = await request(app)
        .get(`/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema2}/attendees`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminCinema1Res.status).toBe(200);
      expect(adminCinema1Res.body.summary.totalValidTickets).toBe(3);
      expect(adminCinema2Res.status).toBe(200);
      expect(adminCinema2Res.body.summary.totalValidTickets).toBe(1);

      const customerRes = await request(app)
        .get(`/api/v1/showtimes/${TEST_IDS.attendeesShowtimeCinema1}/attendees`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(customerRes.status).toBe(403);

      const notFoundRes = await request(app)
        .get(`/api/v1/showtimes/${UNKNOWN_UUID}/attendees`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(notFoundRes.status).toBe(404);
      expect(notFoundRes.body.error.code).toBe('SHOWTIME_NOT_FOUND');
    });

    it('treats overdue pending_payment booking seats as available and expires them on holdSeats', async () => {
      const expiredBookingId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb31';
      const activeBookingId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb32';
      const seatE1 = seatIdsByCode.get('E1')!;
      const seatE2 = seatIdsByCode.get('E2')!;

      await db('booking_seats').whereIn('booking_id', [expiredBookingId, activeBookingId]).del();
      await db('bookings').whereIn('id', [expiredBookingId, activeBookingId]).del();

      try {
        await db('bookings').insert([
          {
            id: expiredBookingId,
            booking_code: 'CNM-EXP001',
            showtime_id: TEST_IDS.showtime,
            cinema_id: SEED_IDS.cinemas.langDaiHoc,
            user_id: null,
            customer_name: 'Expired Guest',
            customer_email: 'expired@example.com',
            customer_phone: '0901111111',
            status: 'pending_payment',
            seats_total_vnd: 95000,
            concessions_total_vnd: 0,
            total_amount_vnd: 95000,
            payment_expires_at: new Date(Date.now() - 60_000).toISOString(),
          },
          {
            id: activeBookingId,
            booking_code: 'CNM-ACT001',
            showtime_id: TEST_IDS.showtime,
            cinema_id: SEED_IDS.cinemas.langDaiHoc,
            user_id: null,
            customer_name: 'Active Guest',
            customer_email: 'active@example.com',
            customer_phone: '0902222222',
            status: 'pending_payment',
            seats_total_vnd: 95000,
            concessions_total_vnd: 0,
            total_amount_vnd: 95000,
            payment_expires_at: new Date(Date.now() + 600_000).toISOString(),
          },
        ]);
        await db('booking_seats').insert([
          {
            booking_id: expiredBookingId,
            showtime_id: TEST_IDS.showtime,
            seat_id: seatE1,
            seat_code_snapshot: 'E1',
            seat_type_snapshot: 'vip',
            unit_price_vnd: 95000,
            status: 'pending_payment',
          },
          {
            booking_id: activeBookingId,
            showtime_id: TEST_IDS.showtime,
            seat_id: seatE2,
            seat_code_snapshot: 'E2',
            seat_type_snapshot: 'vip',
            unit_price_vnd: 95000,
            status: 'pending_payment',
          },
        ]);

        const mapRes = await request(app).get(`/api/v1/showtimes/${TEST_IDS.showtime}/seats`);
        expect(mapRes.status).toBe(200);
        const mapE1 = mapRes.body.seats.find((s: { seatCode: string }) => s.seatCode === 'E1');
        const mapE2 = mapRes.body.seats.find((s: { seatCode: string }) => s.seatCode === 'E2');
        expect(mapE1.status).toBe('available');
        expect(mapE2.status).toBe('held');

        const holdRes = await request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({ showtimeId: TEST_IDS.showtime, seatIds: [seatE1] });
        expect(holdRes.status).toBe(200);

        const expiredBooking = await db<{ status: string }>('bookings')
          .select('status')
          .where('id', expiredBookingId)
          .first();
        const expiredSeat = await db<{ status: string }>('booking_seats')
          .select('status')
          .where('booking_id', expiredBookingId)
          .first();
        const activeBooking = await db<{ status: string }>('bookings')
          .select('status')
          .where('id', activeBookingId)
          .first();
        const activeSeat = await db<{ status: string }>('booking_seats')
          .select('status')
          .where('booking_id', activeBookingId)
          .first();

        expect(expiredBooking?.status).toBe('expired');
        expect(expiredSeat?.status).toBe('expired');
        expect(activeBooking?.status).toBe('pending_payment');
        expect(activeSeat?.status).toBe('pending_payment');

        await request(app)
          .delete(`/api/v1/seat-holds/${holdRes.body.holdToken}`)
          .set('Authorization', `Bearer ${customerToken}`);
      } finally {
        await db('seat_holds')
          .where('showtime_id', TEST_IDS.showtime)
          .andWhere('seat_id', seatE1)
          .del();
        await db('booking_seats').whereIn('booking_id', [expiredBookingId, activeBookingId]).del();
        await db('bookings').whereIn('id', [expiredBookingId, activeBookingId]).del();
      }
    });
  },
);
