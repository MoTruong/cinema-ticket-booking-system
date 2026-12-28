import {
  CinemaSchema,
  ConcessionItemSchema,
  GenreSchema,
  MovieSchema,
  PricingRuleSchema,
  ScreenSchema,
  ScreenSeatsResponseSchema,
  SeatSchema,
} from '@ctbs/shared';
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
const UNKNOWN_UUID = '99999999-9999-4999-8999-999999999999';

function createAuthConfig(): AuthConfig {
  return loadAuthConfig({
    NODE_ENV: 'test',
    JWT_SECRET: '0123456789abcdef0123456789abcdef-cinema-secret',
    JWT_ISSUER: 'cinema-ticket-booking-system',
    JWT_AUDIENCE: 'cinema-ticket-booking-web',
    CORS_ORIGIN: 'http://localhost:5173',
  });
}

describe.skipIf(!hasTestDatabase)('Admin Catalog CRUD API (PostgreSQL 17 integration)', () => {
  let db: Knex;
  let app: Express;
  let adminToken: string;
  let customerToken: string;

  const createdCinemaIds: string[] = [];
  const createdGenreIds: string[] = [];
  const createdMovieIds: string[] = [];
  const createdPricingRuleIds: string[] = [];
  const createdConcessionIds: string[] = [];
  const createdBookingIds: string[] = [];
  const createdShowtimeIds: string[] = [];

  beforeAll(async () => {
    if (!process.env.SEED_DEMO_PASSWORD) {
      process.env.SEED_DEMO_PASSWORD = 'TestDemoPassword123!';
    }

    db = createDbClient('test');
    await db.migrate.latest();
    await db.seed.run();

    const authConfig = createAuthConfig();
    const adminSigned = await signAccessToken(
      { userId: SEED_IDS.users.admin, role: 'admin', cinemaId: null },
      authConfig,
    );
    const customerSigned = await signAccessToken(
      { userId: SEED_IDS.users.customer, role: 'customer', cinemaId: null },
      authConfig,
    );
    adminToken = adminSigned.token;
    customerToken = customerSigned.token;

    app = createApp({
      env: parseApiEnv({
        NODE_ENV: 'test',
        CORS_ORIGIN: 'http://localhost:5173',
        LOG_LEVEL: 'silent',
        RATE_LIMIT_MAX: '1000',
      }),
      logger: createLogger({ level: 'silent' }),
      database: db,
      authConfig,
    });
  });

  afterAll(async () => {
    if (!db) {
      return;
    }
    if (createdBookingIds.length > 0) {
      await db('booking_seats').whereIn('booking_id', createdBookingIds).del();
      await db('bookings').whereIn('id', createdBookingIds).del();
    }
    if (createdShowtimeIds.length > 0) {
      await db('seat_holds').whereIn('showtime_id', createdShowtimeIds).del();
      await db('showtimes').whereIn('id', createdShowtimeIds).del();
    }
    if (createdConcessionIds.length > 0) {
      await db('concession_items').whereIn('id', createdConcessionIds).del();
    }
    if (createdPricingRuleIds.length > 0) {
      await db('pricing_rules').whereIn('id', createdPricingRuleIds).del();
    }
    if (createdMovieIds.length > 0) {
      await db('movie_genres').whereIn('movie_id', createdMovieIds).del();
      await db('movies').whereIn('id', createdMovieIds).del();
    }
    if (createdGenreIds.length > 0) {
      await db('genres').whereIn('id', createdGenreIds).del();
    }
    if (createdCinemaIds.length > 0) {
      await db('cinemas').whereIn('id', createdCinemaIds).del();
    }
    await db.destroy();
  });

  it('enforces 401 and 403 RBAC before hitting PostgreSQL', async () => {
    const noToken = await request(app).post('/api/v1/genres').send({
      name: 'NoAuth',
      slug: 'no-auth',
    });
    expect(noToken.status).toBe(401);

    const nonAdmin = await request(app)
      .post('/api/v1/genres')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ name: 'CustomerBlocked', slug: 'customer-blocked' });
    expect(nonAdmin.status).toBe(403);
  });

  it('creates and updates cinemas, adds screens, and replaces seat layouts (including couple seats)', async () => {
    const suffix = Date.now();
    const createCinemaRes = await request(app)
      .post('/api/v1/cinemas')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Test Cinema ${suffix}`,
        slug: `test-cinema-${suffix}`,
        address: '100 Le Loi, Q1',
        city: 'Ho Chi Minh City',
        phone: '02839998888',
      });
    expect(createCinemaRes.status).toBe(201);
    const cinema = CinemaSchema.parse(createCinemaRes.body);
    createdCinemaIds.push(cinema.id);

    const dupCinemaRes = await request(app)
      .post('/api/v1/cinemas')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Dup',
        slug: cinema.slug,
        address: '200 Le Loi',
        city: 'Hanoi',
      });
    expect(dupCinemaRes.status).toBe(409);

    const updateCinemaRes = await request(app)
      .patch(`/api/v1/cinemas/${cinema.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `Test Cinema Updated ${suffix}`, isActive: false });
    expect(updateCinemaRes.status).toBe(200);
    expect(CinemaSchema.parse(updateCinemaRes.body).isActive).toBe(false);

    const missingCinemaRes = await request(app)
      .patch(`/api/v1/cinemas/${UNKNOWN_UUID}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Missing' });
    expect(missingCinemaRes.status).toBe(404);

    const createScreenRes = await request(app)
      .post(`/api/v1/cinemas/${cinema.id}/screens`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Room VIP',
        supportedFormats: ['2D', '3D'],
        rowCount: 4,
        colCount: 4,
      });
    expect(createScreenRes.status).toBe(201);
    const screen = ScreenSchema.parse(createScreenRes.body);

    const dupScreenRes = await request(app)
      .post(`/api/v1/cinemas/${cinema.id}/screens`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Room VIP',
        supportedFormats: ['2D'],
        rowCount: 4,
        colCount: 4,
      });
    expect(dupScreenRes.status).toBe(409);

    const outOfBoundsRes = await request(app)
      .put(`/api/v1/screens/${screen.id}/seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        seats: [
          {
            rowLabel: 'Z',
            seatNumber: 1,
            seatCode: 'Z1',
            gridRow: 4,
            gridCol: 0,
            seatType: 'standard',
          },
        ],
      });
    expect(outOfBoundsRes.status).toBe(400);

    const replaceSeatsRes = await request(app)
      .put(`/api/v1/screens/${screen.id}/seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        seats: [
          {
            rowLabel: 'A',
            seatNumber: 1,
            seatCode: 'A1',
            gridRow: 0,
            gridCol: 0,
            seatType: 'standard',
          },
          {
            rowLabel: 'B',
            seatNumber: 1,
            seatCode: 'B1',
            gridRow: 1,
            gridCol: 0,
            seatType: 'vip',
          },
          {
            rowLabel: 'C',
            seatNumber: 1,
            seatCode: 'C1',
            gridRow: 2,
            gridCol: 0,
            seatType: 'couple',
            pairGroupCode: 'C-P1',
          },
          {
            rowLabel: 'C',
            seatNumber: 2,
            seatCode: 'C2',
            gridRow: 2,
            gridCol: 1,
            seatType: 'couple',
            pairGroupCode: 'C-P1',
          },
        ],
      });
    expect(replaceSeatsRes.status).toBe(200);
    expect(replaceSeatsRes.body.data).toHaveLength(4);
    const firstSeat = SeatSchema.parse(replaceSeatsRes.body.data[0]);

    // Expand screen rowCount from 4 -> 10 in the same transaction with seats on gridRow 8 and 9
    const expandSeatsRes = await request(app)
      .put(`/api/v1/screens/${screen.id}/seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        rowCount: 10,
        seats: [
          {
            rowLabel: 'A',
            seatNumber: 1,
            seatCode: 'A1',
            gridRow: 0,
            gridCol: 0,
            seatType: 'standard',
          },
          {
            rowLabel: 'I',
            seatNumber: 1,
            seatCode: 'I1',
            gridRow: 8,
            gridCol: 0,
            seatType: 'vip',
          },
          {
            rowLabel: 'J',
            seatNumber: 1,
            seatCode: 'J1',
            gridRow: 9,
            gridCol: 0,
            seatType: 'standard',
          },
        ],
      });
    expect(expandSeatsRes.status).toBe(200);
    expect(expandSeatsRes.body.data).toHaveLength(3);
    const expandedFirstSeat = SeatSchema.parse(expandSeatsRes.body.data[0]);
    expect(firstSeat.seatCode).toBe('A1');

    const getExpandedRes = await request(app)
      .get(`/api/v1/screens/${screen.id}/seats`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(getExpandedRes.status).toBe(200);
    const parsedExpanded = ScreenSeatsResponseSchema.parse(getExpandedRes.body);
    expect(parsedExpanded.screenId).toBe(screen.id);
    expect(parsedExpanded.name).toBe('Room VIP');
    expect(parsedExpanded.rowCount).toBe(10);
    expect(parsedExpanded.colCount).toBe(4);
    expect(parsedExpanded.data.map((s) => s.seatCode)).toEqual(['A1', 'I1', 'J1']);

    // Create a booking referencing expandedFirstSeat to confirm 409 SCREEN_SEATS_IN_USE rolls back row_count too
    const [booking] = await db('bookings')
      .insert({
        booking_code: `ADM${String(suffix).slice(-6)}`,
        showtime_id: SEED_IDS.showtimes.langDaiHocRoom1Slot1,
        cinema_id: SEED_IDS.cinemas.langDaiHoc,
        user_id: SEED_IDS.users.customer,
        customer_name: 'Test Book',
        customer_email: 'book@example.com',
        customer_phone: '0901234567',
        status: 'confirmed',
        seats_total_vnd: 80000,
        concessions_total_vnd: 0,
        total_amount_vnd: 80000,
      })
      .returning(['id']);
    if (booking) {
      createdBookingIds.push(booking.id);
      await db('booking_seats').insert({
        booking_id: booking.id,
        showtime_id: SEED_IDS.showtimes.langDaiHocRoom1Slot1,
        seat_id: expandedFirstSeat.id,
        seat_code_snapshot: expandedFirstSeat.seatCode,
        seat_type_snapshot: expandedFirstSeat.seatType,
        unit_price_vnd: 80000,
        status: 'confirmed',
      });

      const inUseRes = await request(app)
        .put(`/api/v1/screens/${screen.id}/seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          rowCount: 12,
          seats: [
            {
              rowLabel: 'A',
              seatNumber: 1,
              seatCode: 'A1',
              gridRow: 0,
              gridCol: 0,
              seatType: 'standard',
            },
          ],
        });
      expect(inUseRes.status).toBe(409);
      expect(inUseRes.body.error.code).toBe('SCREEN_SEATS_IN_USE');

      const afterRollbackRes = await request(app)
        .get(`/api/v1/screens/${screen.id}/seats`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(afterRollbackRes.status).toBe(200);
      expect(ScreenSeatsResponseSchema.parse(afterRollbackRes.body).rowCount).toBe(10);

      const dbScreen = await db('screens').select('row_count').where({ id: screen.id }).first();
      expect(Number(dbScreen?.row_count)).toBe(10);
    }
  });

  it('rejects replaceScreenSeats with 409 when active seat_holds exist and succeeds after expiry', async () => {
    const suffix = Date.now();
    const createCinemaRes = await request(app)
      .post('/api/v1/cinemas')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Hold Guard Cinema ${suffix}`,
        slug: `hold-guard-cinema-${suffix}`,
        address: '200 Nguyen Hue, Q1',
        city: 'Ho Chi Minh City',
      });
    expect(createCinemaRes.status).toBe(201);
    const cinema = CinemaSchema.parse(createCinemaRes.body);
    createdCinemaIds.push(cinema.id);

    const createScreenRes = await request(app)
      .post(`/api/v1/cinemas/${cinema.id}/screens`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Room Hold Guard',
        supportedFormats: ['2D'],
        rowCount: 4,
        colCount: 4,
      });
    expect(createScreenRes.status).toBe(201);
    const screen = ScreenSchema.parse(createScreenRes.body);

    const initSeatsRes = await request(app)
      .put(`/api/v1/screens/${screen.id}/seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        seats: [
          {
            rowLabel: 'A',
            seatNumber: 1,
            seatCode: 'A1',
            gridRow: 0,
            gridCol: 0,
            seatType: 'standard',
          },
          {
            rowLabel: 'A',
            seatNumber: 2,
            seatCode: 'A2',
            gridRow: 0,
            gridCol: 1,
            seatType: 'standard',
          },
        ],
      });
    expect(initSeatsRes.status).toBe(200);
    const seatA1 = SeatSchema.parse(initSeatsRes.body.data[0]);

    const [showtime] = await db('showtimes')
      .insert({
        movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
        cinema_id: cinema.id,
        screen_id: screen.id,
        format: '2D',
        starts_at: '2027-08-01T12:00:00.000Z',
        ends_at: '2027-08-01T14:30:00.000Z',
        status: 'on_sale',
        created_by: SEED_IDS.users.admin,
      })
      .returning(['id']);
    expect(showtime).toBeDefined();
    createdShowtimeIds.push(showtime!.id);

    const holdToken = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
    const [hold] = await db('seat_holds')
      .insert({
        showtime_id: showtime!.id,
        seat_id: seatA1.id,
        hold_token: holdToken,
        user_id: SEED_IDS.users.customer,
        expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
      })
      .returning(['id']);
    expect(hold).toBeDefined();

    // Active hold must block replacement and preserve hold + seats + row_count
    const blockedRes = await request(app)
      .put(`/api/v1/screens/${screen.id}/seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        rowCount: 6,
        seats: [
          {
            rowLabel: 'B',
            seatNumber: 1,
            seatCode: 'B1',
            gridRow: 1,
            gridCol: 0,
            seatType: 'vip',
          },
        ],
      });
    expect(blockedRes.status).toBe(409);
    expect(blockedRes.body.error.code).toBe('SCREEN_SEATS_IN_USE');

    const remainingHold = await db('seat_holds').where({ id: hold!.id }).first();
    expect(remainingHold).toBeDefined();
    const afterRollback = await db('screens').select('row_count').where({ id: screen.id }).first();
    expect(Number(afterRollback?.row_count)).toBe(4);
    const unchangedSeats = await db('seats').where({ screen_id: screen.id }).orderBy('seat_code');
    expect(unchangedSeats.map((s) => s.seat_code)).toEqual(['A1', 'A2']);

    // Expire hold -> replacement must now succeed
    await db('seat_holds')
      .where({ id: hold!.id })
      .update({ expires_at: new Date(Date.now() - 60_000).toISOString() });

    const allowedRes = await request(app)
      .put(`/api/v1/screens/${screen.id}/seats`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        rowCount: 6,
        seats: [
          {
            rowLabel: 'B',
            seatNumber: 1,
            seatCode: 'B1',
            gridRow: 1,
            gridCol: 0,
            seatType: 'vip',
          },
        ],
      });
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.body.data).toHaveLength(1);
    expect(allowedRes.body.data[0].seatCode).toBe('B1');

    const updatedScreen = await db('screens').select('row_count').where({ id: screen.id }).first();
    expect(Number(updatedScreen?.row_count)).toBe(6);
  });

  it('reads seeded screen seat layout via GET /api/v1/screens/:screenId/seats with 401/403/404 guards', async () => {
    const noToken = await request(app).get(
      `/api/v1/screens/${SEED_IDS.screens.langDaiHocRoom1}/seats`,
    );
    expect(noToken.status).toBe(401);

    const customerRes = await request(app)
      .get(`/api/v1/screens/${SEED_IDS.screens.langDaiHocRoom1}/seats`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(customerRes.status).toBe(403);

    const missingRes = await request(app)
      .get(`/api/v1/screens/${UNKNOWN_UUID}/seats`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(missingRes.status).toBe(404);
    expect(missingRes.body.error.code).toBe('SCREEN_NOT_FOUND');

    const seededRes = await request(app)
      .get(`/api/v1/screens/${SEED_IDS.screens.langDaiHocRoom1}/seats`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(seededRes.status).toBe(200);
    const parsed = ScreenSeatsResponseSchema.parse(seededRes.body);
    expect(parsed.screenId).toBe(SEED_IDS.screens.langDaiHocRoom1);
    expect(parsed.name).toBe('Phòng 01');
    expect(parsed.rowCount).toBe(8);
    expect(parsed.colCount).toBe(13);
    expect(parsed.data).toHaveLength(96);

    for (let i = 1; i < parsed.data.length; i += 1) {
      const prev = parsed.data[i - 1]!;
      const curr = parsed.data[i]!;
      expect(
        curr.gridRow > prev.gridRow ||
          (curr.gridRow === prev.gridRow && curr.gridCol > prev.gridCol),
      ).toBe(true);
    }

    const rowTypes = new Map<string, Set<string>>();
    for (const seat of parsed.data) {
      const set = rowTypes.get(seat.rowLabel) ?? new Set<string>();
      set.add(seat.seatType);
      rowTypes.set(seat.rowLabel, set);
    }
    expect([...(rowTypes.get('A') ?? [])]).toEqual(['standard']);
    expect([...(rowTypes.get('B') ?? [])]).toEqual(['standard']);
    expect([...(rowTypes.get('C') ?? [])]).toEqual(['standard']);
    expect([...(rowTypes.get('D') ?? [])]).toEqual(['vip']);
    expect([...(rowTypes.get('E') ?? [])]).toEqual(['vip']);
    expect([...(rowTypes.get('F') ?? [])]).toEqual(['vip']);
    expect([...(rowTypes.get('G') ?? [])]).toEqual(['vip']);
    expect([...(rowTypes.get('H') ?? [])]).toEqual(['couple']);
  });

  it('creates genres, movies, pricing rules, and concessions in PostgreSQL 17', async () => {
    const suffix = Date.now();
    const genreRes = await request(app)
      .post('/api/v1/genres')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `Doc ${suffix}`, slug: `doc-${suffix}` });
    expect(genreRes.status).toBe(201);
    const genre = GenreSchema.parse(genreRes.body);
    createdGenreIds.push(genre.id);

    const dupGenreRes = await request(app)
      .post('/api/v1/genres')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `Doc ${suffix}`, slug: `doc-${suffix}` });
    expect(dupGenreRes.status).toBe(409);

    const movieRes = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: `Admin Test Movie ${suffix}`,
        slug: `admin-test-movie-${suffix}`,
        durationMinutes: 120,
        releaseDate: '2026-12-01',
        endDate: '2026-12-31',
        ageRating: 'T13',
        language: 'Vietnamese',
        status: 'now_showing',
        genreIds: [genre.id],
      });
    expect(movieRes.status).toBe(201);
    const movie = MovieSchema.parse(movieRes.body);
    createdMovieIds.push(movie.id);

    const badGenreMovieRes = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Bad Genre Movie',
        slug: `bad-genre-movie-${suffix}`,
        durationMinutes: 90,
        releaseDate: '2026-12-01',
        ageRating: 'P',
        language: 'Vietnamese',
        genreIds: [UNKNOWN_UUID],
      });
    expect(badGenreMovieRes.status).toBe(400);

    const updateMovieRes = await request(app)
      .patch(`/api/v1/movies/${movie.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: `Admin Test Movie Updated ${suffix}`,
        genreIds: [genre.id, SEED_IDS.genres.action],
      });
    expect(updateMovieRes.status).toBe(200);
    expect(MovieSchema.parse(updateMovieRes.body).genres).toHaveLength(2);

    const badEndDateRes = await request(app)
      .patch(`/api/v1/movies/${movie.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ endDate: '2026-11-01' });
    expect(badEndDateRes.status).toBe(400);

    const pricingRes = await request(app)
      .post('/api/v1/pricing-rules')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Rule ${suffix}`,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        format: '2D',
        seatType: 'standard',
        dayType: 'weekday',
        timeSlot: 'morning',
        priceVnd: 65000,
        effectiveFrom: '2026-12-01',
      });
    expect(pricingRes.status).toBe(201);
    const rule = PricingRuleSchema.parse(pricingRes.body);
    createdPricingRuleIds.push(rule.id);

    const missingCinemaPricing = await request(app)
      .post('/api/v1/pricing-rules')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Missing',
        cinemaId: UNKNOWN_UUID,
        format: '2D',
        seatType: 'standard',
        dayType: 'weekday',
        timeSlot: 'morning',
        priceVnd: 65000,
        effectiveFrom: '2026-12-01',
      });
    expect(missingCinemaPricing.status).toBe(404);

    const concessionRes = await request(app)
      .post('/api/v1/concessions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        name: `Admin Combo ${suffix}`,
        priceVnd: 99000,
      });
    expect(concessionRes.status).toBe(201);
    const concession = ConcessionItemSchema.parse(concessionRes.body);
    createdConcessionIds.push(concession.id);
  });
});
