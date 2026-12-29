import { randomUUID } from 'node:crypto';
import { OccupancyReportResponseSchema, RevenueReportResponseSchema } from '@ctbs/shared';
import type { Express } from 'express';
import type { Knex } from 'knex';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadAuthConfig, signAccessToken, type AuthConfig } from '../src/auth/index.js';
import { parseApiEnv } from '../src/config/env.js';
import { createDbClient } from '../src/db/client.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import { createLogger } from '../src/lib/logger.js';

const hasTestDatabase = Boolean(process.env.API_TEST_DATABASE_URL?.trim());

describe.skipIf(!hasTestDatabase)('Reports API (PostgreSQL 17 integration)', () => {
  let db: Knex;
  let app: Express;
  let authConfig: AuthConfig;
  let adminToken: string;
  let managerCinema1Token: string;
  let managerCinema2Token: string;

  const createdBookingIds: string[] = [];
  const createdShowtimeIds: string[] = [];
  const createdScreenIds: string[] = [];
  const createdConcessionIds: string[] = [];
  const createdMovieIds: string[] = [];

  function uniqueCode(prefix: string): string {
    return `${prefix}-${randomUUID().slice(0, 8).toUpperCase()}`;
  }

  async function cleanupFixtures() {
    if (!db) {
      return;
    }
    if (createdBookingIds.length > 0) {
      await db('booking_concessions').whereIn('booking_id', createdBookingIds).del();
      await db('booking_seats').whereIn('booking_id', createdBookingIds).del();
      await db('bookings').whereIn('id', createdBookingIds).del();
      createdBookingIds.length = 0;
    }
    if (createdShowtimeIds.length > 0) {
      await db('showtimes').whereIn('id', createdShowtimeIds).del();
      createdShowtimeIds.length = 0;
    }
    if (createdScreenIds.length > 0) {
      await db('seats').whereIn('screen_id', createdScreenIds).del();
      await db('screens').whereIn('id', createdScreenIds).del();
      createdScreenIds.length = 0;
    }
    if (createdConcessionIds.length > 0) {
      await db('concession_items').whereIn('id', createdConcessionIds).del();
      createdConcessionIds.length = 0;
    }
    if (createdMovieIds.length > 0) {
      await db('movies').whereIn('id', createdMovieIds).del();
      createdMovieIds.length = 0;
    }
  }

  async function createTestMovie(title: string): Promise<string> {
    const id = randomUUID();
    await db('movies').insert({
      id,
      title,
      slug: `rpt-movie-${id.slice(0, 8)}`,
      duration_minutes: 120,
      release_date: '2026-12-01',
      age_rating: 'T13',
      language: 'Vietnamese',
      status: 'now_showing',
    });
    createdMovieIds.push(id);
    return id;
  }

  async function createTestScreenWithSeats(
    cinemaId: string,
    name: string,
    seatSpecs: Array<{
      rowLabel: string;
      seatNumber: number;
      seatCode: string;
      gridRow: number;
      gridCol: number;
      seatType: 'standard' | 'vip' | 'couple';
      isActive?: boolean;
    }>,
  ): Promise<{ screenId: string; seatIdsByCode: Map<string, string> }> {
    const screenId = randomUUID();
    await db('screens').insert({
      id: screenId,
      cinema_id: cinemaId,
      name: `${name}-${screenId.slice(0, 6)}`,
      supported_formats: ['2D'],
      row_count: 10,
      col_count: 10,
      is_active: true,
    });
    createdScreenIds.push(screenId);

    const seatIdsByCode = new Map<string, string>();
    const seatRows = seatSpecs.map((spec) => {
      const id = randomUUID();
      seatIdsByCode.set(spec.seatCode, id);
      return {
        id,
        screen_id: screenId,
        row_label: spec.rowLabel,
        seat_number: spec.seatNumber,
        seat_code: spec.seatCode,
        grid_row: spec.gridRow,
        grid_col: spec.gridCol,
        seat_type: spec.seatType,
        is_active: spec.isActive ?? true,
      };
    });
    if (seatRows.length > 0) {
      await db('seats').insert(seatRows);
    }

    return { screenId, seatIdsByCode };
  }

  function buildSeatGrid(
    rowLabel: string,
    count: number,
    options: {
      gridRow?: number;
      seatType?: 'standard' | 'vip' | 'couple';
      isActive?: boolean;
      startNumber?: number;
    } = {},
  ) {
    const gridRow = options.gridRow ?? 0;
    const seatType = options.seatType ?? 'standard';
    const isActive = options.isActive ?? true;
    const startNumber = options.startNumber ?? 1;
    return Array.from({ length: count }, (_, idx) => {
      const seatNumber = startNumber + idx;
      return {
        rowLabel,
        seatNumber,
        seatCode: `${rowLabel}${seatNumber}`,
        gridRow,
        gridCol: seatNumber - 1,
        seatType,
        isActive,
      };
    });
  }

  async function createTestConcession(name: string, priceVnd: number): Promise<string> {
    const id = randomUUID();
    await db('concession_items').insert({
      id,
      cinema_id: null,
      name,
      price_vnd: priceVnd,
      is_active: true,
    });
    createdConcessionIds.push(id);
    return id;
  }

  async function createTestShowtime(params: {
    movieId: string;
    cinemaId: string;
    screenId: string;
    startsAt: string;
    endsAt: string;
    status: 'draft' | 'on_sale' | 'started' | 'completed' | 'cancelled';
  }): Promise<string> {
    const id = randomUUID();
    await db('showtimes').insert({
      id,
      movie_id: params.movieId,
      cinema_id: params.cinemaId,
      screen_id: params.screenId,
      format: '2D',
      starts_at: params.startsAt,
      ends_at: params.endsAt,
      status: params.status,
    });
    createdShowtimeIds.push(id);
    return id;
  }

  async function insertBooking(params: {
    showtimeId: string;
    cinemaId: string;
    status: 'pending_payment' | 'confirmed' | 'cancelled' | 'expired' | 'refunded';
    seats: Array<{
      seatId: string;
      seatCode: string;
      seatType: 'standard' | 'vip' | 'couple';
      unitPriceVnd: number;
      checkedInAt?: string;
      checkedInBy?: string;
    }>;
    concessions?: Array<{
      concessionItemId: string;
      name: string;
      quantity: number;
      unitPriceVnd: number;
    }>;
  }): Promise<string> {
    const bookingId = randomUUID();
    const seatsTotalVnd = params.seats.reduce((sum, s) => sum + s.unitPriceVnd, 0);
    const concessionsTotalVnd = (params.concessions ?? []).reduce(
      (sum, c) => sum + c.quantity * c.unitPriceVnd,
      0,
    );
    const totalAmountVnd = seatsTotalVnd + concessionsTotalVnd;

    await db('bookings').insert({
      id: bookingId,
      booking_code: uniqueCode('RPT'),
      showtime_id: params.showtimeId,
      cinema_id: params.cinemaId,
      customer_name: 'Report Test Customer',
      customer_email: 'report-test@cinema.local',
      customer_phone: '0901234567',
      status: params.status,
      seats_total_vnd: seatsTotalVnd,
      concessions_total_vnd: concessionsTotalVnd,
      total_amount_vnd: totalAmountVnd,
      confirmed_at: params.status === 'confirmed' ? new Date() : null,
      cancelled_at: params.status === 'cancelled' ? new Date() : null,
    });
    createdBookingIds.push(bookingId);

    await db('booking_seats').insert(
      params.seats.map((seat) => ({
        id: randomUUID(),
        booking_id: bookingId,
        showtime_id: params.showtimeId,
        seat_id: seat.seatId,
        seat_code_snapshot: seat.seatCode,
        seat_type_snapshot: seat.seatType,
        unit_price_vnd: seat.unitPriceVnd,
        status: params.status,
        checked_in_at: seat.checkedInAt ?? null,
        checked_in_by: seat.checkedInBy ?? null,
      })),
    );

    if (params.concessions && params.concessions.length > 0) {
      await db('booking_concessions').insert(
        params.concessions.map((item) => ({
          id: randomUUID(),
          booking_id: bookingId,
          concession_item_id: item.concessionItemId,
          item_name_snapshot: item.name,
          quantity: item.quantity,
          unit_price_vnd: item.unitPriceVnd,
          line_total_vnd: item.quantity * item.unitPriceVnd,
        })),
      );
    }

    return bookingId;
  }

  beforeAll(async () => {
    if (!process.env.SEED_DEMO_PASSWORD) {
      process.env.SEED_DEMO_PASSWORD = 'TestDemoPassword123!';
    }

    db = createDbClient('test');
    await db.migrate.latest();
    await db.seed.run();

    authConfig = loadAuthConfig({
      NODE_ENV: 'test',
      JWT_SECRET: '0123456789abcdef0123456789abcdef-pg-reports',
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
    managerCinema1Token = (
      await signAccessToken(
        {
          userId: SEED_IDS.users.managerLangDaiHoc,
          role: 'manager',
          cinemaId: SEED_IDS.cinemas.langDaiHoc,
        },
        authConfig,
      )
    ).token;
    managerCinema2Token = (
      await signAccessToken(
        {
          userId: SEED_IDS.users.managerTanPhu,
          role: 'manager',
          cinemaId: SEED_IDS.cinemas.tanPhu,
        },
        authConfig,
      )
    ).token;

    app = createApp({
      env: parseApiEnv({
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        CORS_ORIGIN: 'http://localhost:5173',
        RATE_LIMIT_WINDOW_MS: '60000',
        RATE_LIMIT_MAX: '1000',
        TRUST_PROXY: 'false',
      }),
      logger: createLogger({ level: 'silent' }),
      database: db,
      authConfig,
    });
  });

  afterEach(async () => {
    await cleanupFixtures();
  });

  afterAll(async () => {
    await cleanupFixtures();
    if (db) {
      await db.destroy();
    }
  });

  describe('GET /api/v1/reports/revenue', () => {
    it('matches Sprint 3 reference dataset, excludes non-confirmed bookings, enforces manager scope, and reflects cancellations', async () => {
      const movie1Id = await createTestMovie('Phim Đối Soát S3-09');
      const movie2Id = await createTestMovie('Phim Rạp Khác S3-09');
      const combo95kId = await createTestConcession('Combo Đối Soát 95k', 95_000);
      const combo50kId = await createTestConcession('Combo Rạp Khác 50k', 50_000);

      const screen1A = await createTestScreenWithSeats(SEED_IDS.cinemas.langDaiHoc, 'RPT-1A', [
        { rowLabel: 'A', seatNumber: 1, seatCode: 'A1', gridRow: 0, gridCol: 0, seatType: 'vip' },
        {
          rowLabel: 'A',
          seatNumber: 2,
          seatCode: 'A2',
          gridRow: 0,
          gridCol: 1,
          seatType: 'standard',
        },
        {
          rowLabel: 'A',
          seatNumber: 3,
          seatCode: 'A3',
          gridRow: 0,
          gridCol: 2,
          seatType: 'standard',
        },
        {
          rowLabel: 'A',
          seatNumber: 4,
          seatCode: 'A4',
          gridRow: 0,
          gridCol: 3,
          seatType: 'standard',
        },
        {
          rowLabel: 'A',
          seatNumber: 5,
          seatCode: 'A5',
          gridRow: 0,
          gridCol: 4,
          seatType: 'standard',
        },
      ]);

      const screen1B = await createTestScreenWithSeats(SEED_IDS.cinemas.langDaiHoc, 'RPT-1B', [
        { rowLabel: 'H', seatNumber: 7, seatCode: 'H7', gridRow: 0, gridCol: 0, seatType: 'vip' },
        { rowLabel: 'H', seatNumber: 8, seatCode: 'H8', gridRow: 0, gridCol: 1, seatType: 'vip' },
      ]);

      const screen2 = await createTestScreenWithSeats(SEED_IDS.cinemas.tanPhu, 'RPT-2', [
        {
          rowLabel: 'B',
          seatNumber: 1,
          seatCode: 'B1',
          gridRow: 0,
          gridCol: 0,
          seatType: 'standard',
        },
        {
          rowLabel: 'B',
          seatNumber: 2,
          seatCode: 'B2',
          gridRow: 0,
          gridCol: 1,
          seatType: 'standard',
        },
      ]);

      const showtime1 = await createTestShowtime({
        movieId: movie1Id,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screen1A.screenId,
        startsAt: '2028-07-10T14:00:00+07:00',
        endsAt: '2028-07-10T16:00:00+07:00',
        status: 'on_sale',
      });

      const showtime2 = await createTestShowtime({
        movieId: movie1Id,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screen1B.screenId,
        startsAt: '2028-07-10T19:00:00+07:00',
        endsAt: '2028-07-10T21:00:00+07:00',
        status: 'started',
      });

      const showtimeCinema2 = await createTestShowtime({
        movieId: movie2Id,
        cinemaId: SEED_IDS.cinemas.tanPhu,
        screenId: screen2.screenId,
        startsAt: '2028-07-10T19:30:00+07:00',
        endsAt: '2028-07-10T21:30:00+07:00',
        status: 'completed',
      });

      // Booking #1 (Showtime 1): 1 VIP seat (125k) + 1 combo (95k)
      const booking1Id = await insertBooking({
        showtimeId: showtime1,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'confirmed',
        seats: [
          {
            seatId: screen1A.seatIdsByCode.get('A1')!,
            seatCode: 'A1',
            seatType: 'vip',
            unitPriceVnd: 125_000,
          },
        ],
        concessions: [
          {
            concessionItemId: combo95kId,
            name: 'Combo Đối Soát 95k',
            quantity: 1,
            unitPriceVnd: 95_000,
          },
        ],
      });

      // Booking #2 (Showtime 2): 2 VIP seats H7-H8 (270k, H7 already checked in) + 0 combo
      await insertBooking({
        showtimeId: showtime2,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'confirmed',
        seats: [
          {
            seatId: screen1B.seatIdsByCode.get('H7')!,
            seatCode: 'H7',
            seatType: 'vip',
            unitPriceVnd: 135_000,
            checkedInAt: '2028-07-10T11:50:00Z',
            checkedInBy: SEED_IDS.users.staffLangDaiHoc,
          },
          {
            seatId: screen1B.seatIdsByCode.get('H8')!,
            seatCode: 'H8',
            seatType: 'vip',
            unitPriceVnd: 135_000,
          },
        ],
      });

      // Non-confirmed bookings that MUST be excluded
      await insertBooking({
        showtimeId: showtime1,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'pending_payment',
        seats: [
          {
            seatId: screen1A.seatIdsByCode.get('A2')!,
            seatCode: 'A2',
            seatType: 'standard',
            unitPriceVnd: 75_000,
          },
        ],
        concessions: [
          { concessionItemId: combo50kId, name: 'Combo', quantity: 1, unitPriceVnd: 50_000 },
        ],
      });
      await insertBooking({
        showtimeId: showtime1,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'cancelled',
        seats: [
          {
            seatId: screen1A.seatIdsByCode.get('A3')!,
            seatCode: 'A3',
            seatType: 'standard',
            unitPriceVnd: 75_000,
          },
        ],
      });
      await insertBooking({
        showtimeId: showtime1,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'expired',
        seats: [
          {
            seatId: screen1A.seatIdsByCode.get('A4')!,
            seatCode: 'A4',
            seatType: 'standard',
            unitPriceVnd: 75_000,
          },
        ],
      });
      await insertBooking({
        showtimeId: showtime1,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'refunded',
        seats: [
          {
            seatId: screen1A.seatIdsByCode.get('A5')!,
            seatCode: 'A5',
            seatType: 'standard',
            unitPriceVnd: 75_000,
          },
        ],
      });

      // Cinema 2 booking
      await insertBooking({
        showtimeId: showtimeCinema2,
        cinemaId: SEED_IDS.cinemas.tanPhu,
        status: 'confirmed',
        seats: [
          {
            seatId: screen2.seatIdsByCode.get('B1')!,
            seatCode: 'B1',
            seatType: 'standard',
            unitPriceVnd: 90_000,
          },
          {
            seatId: screen2.seatIdsByCode.get('B2')!,
            seatCode: 'B2',
            seatType: 'standard',
            unitPriceVnd: 90_000,
          },
        ],
        concessions: [
          { concessionItemId: combo50kId, name: 'Combo 50k', quantity: 1, unitPriceVnd: 50_000 },
        ],
      });

      // Admin querying Cinema 1 & Manager querying own cinema without cinemaId match Sprint 3 reference totals
      for (const queryUrl of [
        `/api/v1/reports/revenue?from=2028-07-10&to=2028-07-10&cinemaId=${SEED_IDS.cinemas.langDaiHoc}`,
      ]) {
        const adminRes = await request(app)
          .get(queryUrl)
          .set('Authorization', `Bearer ${adminToken}`);
        expect(adminRes.status).toBe(200);
        expect(RevenueReportResponseSchema.parse(adminRes.body)).toEqual({
          from: '2028-07-10',
          to: '2028-07-10',
          groupBy: 'day',
          summary: {
            totalBookings: 2,
            totalTicketsSold: 3,
            totalSeatsRevenueVnd: 395_000,
            totalConcessionsRevenueVnd: 95_000,
            totalRevenueVnd: 490_000,
          },
          buckets: [
            {
              key: '2028-07-10',
              label: '10/07/2028',
              bookingsCount: 2,
              ticketsSold: 3,
              seatsRevenueVnd: 395_000,
              concessionsRevenueVnd: 95_000,
              totalRevenueVnd: 490_000,
            },
          ],
        });
      }

      const managerOwnRes = await request(app)
        .get('/api/v1/reports/revenue?from=2028-07-10&to=2028-07-10')
        .set('Authorization', `Bearer ${managerCinema1Token}`);
      expect(managerOwnRes.status).toBe(200);
      expect(managerOwnRes.body.summary).toEqual({
        totalBookings: 2,
        totalTicketsSold: 3,
        totalSeatsRevenueVnd: 395_000,
        totalConcessionsRevenueVnd: 95_000,
        totalRevenueVnd: 490_000,
      });

      // Manager querying Cinema 2 is forbidden (403)
      const managerOtherCinemaRes = await request(app)
        .get(
          `/api/v1/reports/revenue?from=2028-07-10&to=2028-07-10&cinemaId=${SEED_IDS.cinemas.tanPhu}`,
        )
        .set('Authorization', `Bearer ${managerCinema1Token}`);
      expect(managerOtherCinemaRes.status).toBe(403);
      expect(managerOtherCinemaRes.body.error.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');

      // Admin chain-wide groupBy=cinema, movie, month
      const byCinemaRes = await request(app)
        .get('/api/v1/reports/revenue?from=2028-07-10&to=2028-07-10&groupBy=cinema')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(byCinemaRes.status).toBe(200);
      expect(byCinemaRes.body.summary).toEqual({
        totalBookings: 3,
        totalTicketsSold: 5,
        totalSeatsRevenueVnd: 575_000,
        totalConcessionsRevenueVnd: 145_000,
        totalRevenueVnd: 720_000,
      });
      expect(byCinemaRes.body.buckets).toHaveLength(2);
      expect(byCinemaRes.body.buckets[0].key).toBe(SEED_IDS.cinemas.langDaiHoc);
      expect(byCinemaRes.body.buckets[0].totalRevenueVnd).toBe(490_000);
      expect(byCinemaRes.body.buckets[1].key).toBe(SEED_IDS.cinemas.tanPhu);
      expect(byCinemaRes.body.buckets[1].totalRevenueVnd).toBe(230_000);

      const byMovieRes = await request(app)
        .get(
          `/api/v1/reports/revenue?from=2028-07-10&to=2028-07-10&movieId=${movie2Id}&groupBy=movie`,
        )
        .set('Authorization', `Bearer ${adminToken}`);
      expect(byMovieRes.status).toBe(200);
      expect(byMovieRes.body.buckets).toEqual([
        {
          key: movie2Id,
          label: 'Phim Rạp Khác S3-09',
          bookingsCount: 1,
          ticketsSold: 2,
          seatsRevenueVnd: 180_000,
          concessionsRevenueVnd: 50_000,
          totalRevenueVnd: 230_000,
        },
      ]);

      const byMonthRes = await request(app)
        .get('/api/v1/reports/revenue?from=2028-07-01&to=2028-07-31&groupBy=month')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(byMonthRes.status).toBe(200);
      expect(byMonthRes.body.buckets).toEqual([
        {
          key: '2028-07',
          label: '07/2028',
          bookingsCount: 3,
          ticketsSold: 5,
          seatsRevenueVnd: 575_000,
          concessionsRevenueVnd: 145_000,
          totalRevenueVnd: 720_000,
        },
      ]);

      // Cancel Booking #1 -> Cinema 1 drops to 2 tickets / 270,000 VND
      await db('bookings')
        .where({ id: booking1Id })
        .update({ status: 'cancelled', cancelled_at: new Date() });
      await db('booking_seats').where({ booking_id: booking1Id }).update({ status: 'cancelled' });

      const afterCancelRes = await request(app)
        .get('/api/v1/reports/revenue?from=2028-07-10&to=2028-07-10')
        .set('Authorization', `Bearer ${managerCinema1Token}`);
      expect(afterCancelRes.status).toBe(200);
      expect(afterCancelRes.body.summary).toEqual({
        totalBookings: 1,
        totalTicketsSold: 2,
        totalSeatsRevenueVnd: 270_000,
        totalConcessionsRevenueVnd: 0,
        totalRevenueVnd: 270_000,
      });
    });

    it('never multiplies concession revenue across multi-seat and multi-concession bookings', async () => {
      const movieId = await createTestMovie('Phim Combo Không Nhân Bản');
      const comboA = await createTestConcession('Bắp Lớn 60k', 60_000);
      const comboB = await createTestConcession('Nước Ngọt 35k', 35_000);
      const screen = await createTestScreenWithSeats(SEED_IDS.cinemas.langDaiHoc, 'RPT-COMBO', [
        {
          rowLabel: 'C',
          seatNumber: 1,
          seatCode: 'C1',
          gridRow: 0,
          gridCol: 0,
          seatType: 'standard',
        },
        {
          rowLabel: 'C',
          seatNumber: 2,
          seatCode: 'C2',
          gridRow: 0,
          gridCol: 1,
          seatType: 'standard',
        },
        {
          rowLabel: 'C',
          seatNumber: 3,
          seatCode: 'C3',
          gridRow: 0,
          gridCol: 2,
          seatType: 'standard',
        },
      ]);

      const showtimeId = await createTestShowtime({
        movieId,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screen.screenId,
        startsAt: '2028-08-10T18:00:00+07:00',
        endsAt: '2028-08-10T20:00:00+07:00',
        status: 'on_sale',
      });

      await insertBooking({
        showtimeId,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'confirmed',
        seats: [
          {
            seatId: screen.seatIdsByCode.get('C1')!,
            seatCode: 'C1',
            seatType: 'standard',
            unitPriceVnd: 95_000,
            checkedInAt: '2028-08-10T10:50:00Z',
            checkedInBy: SEED_IDS.users.staffLangDaiHoc,
          },
          {
            seatId: screen.seatIdsByCode.get('C2')!,
            seatCode: 'C2',
            seatType: 'standard',
            unitPriceVnd: 95_000,
          },
          {
            seatId: screen.seatIdsByCode.get('C3')!,
            seatCode: 'C3',
            seatType: 'standard',
            unitPriceVnd: 95_000,
          },
        ],
        concessions: [
          { concessionItemId: comboA, name: 'Bắp Lớn 60k', quantity: 1, unitPriceVnd: 60_000 },
          { concessionItemId: comboB, name: 'Nước Ngọt 35k', quantity: 1, unitPriceVnd: 35_000 },
        ],
      });

      const res = await request(app)
        .get(`/api/v1/reports/revenue?from=2028-08-10&to=2028-08-10&movieId=${movieId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(RevenueReportResponseSchema.parse(res.body)).toEqual({
        from: '2028-08-10',
        to: '2028-08-10',
        groupBy: 'day',
        summary: {
          totalBookings: 1,
          totalTicketsSold: 3,
          totalSeatsRevenueVnd: 285_000,
          totalConcessionsRevenueVnd: 95_000,
          totalRevenueVnd: 380_000,
        },
        buckets: [
          {
            key: '2028-08-10',
            label: '10/08/2028',
            bookingsCount: 1,
            ticketsSold: 3,
            seatsRevenueVnd: 285_000,
            concessionsRevenueVnd: 95_000,
            totalRevenueVnd: 380_000,
          },
        ],
      });
    });

    it('buckets midnight-boundary showtimes using Asia/Ho_Chi_Minh timezone and handles empty date ranges', async () => {
      const movieId = await createTestMovie('Phim Giáp Ranh Ngày VN');
      const screen = await createTestScreenWithSeats(SEED_IDS.cinemas.langDaiHoc, 'RPT-VN-TZ', [
        {
          rowLabel: 'D',
          seatNumber: 1,
          seatCode: 'D1',
          gridRow: 0,
          gridCol: 0,
          seatType: 'standard',
        },
        {
          rowLabel: 'D',
          seatNumber: 2,
          seatCode: 'D2',
          gridRow: 0,
          gridCol: 1,
          seatType: 'standard',
        },
      ]);

      // 2026-12-19 23:30+07:00 == 2026-12-19 16:30Z (VN Dec 19)
      const showtimeDay19 = await createTestShowtime({
        movieId,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screen.screenId,
        startsAt: '2026-12-19T23:30:00+07:00',
        endsAt: '2026-12-20T00:15:00+07:00',
        status: 'completed',
      });

      // 2026-12-20 00:30+07:00 == 2026-12-19 17:30Z (still UTC Dec 19, but VN Dec 20!)
      const showtimeDay20 = await createTestShowtime({
        movieId,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screen.screenId,
        startsAt: '2026-12-20T00:30:00+07:00',
        endsAt: '2026-12-20T02:30:00+07:00',
        status: 'completed',
      });

      await insertBooking({
        showtimeId: showtimeDay19,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'confirmed',
        seats: [
          {
            seatId: screen.seatIdsByCode.get('D1')!,
            seatCode: 'D1',
            seatType: 'standard',
            unitPriceVnd: 100_000,
          },
        ],
      });

      await insertBooking({
        showtimeId: showtimeDay20,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'confirmed',
        seats: [
          {
            seatId: screen.seatIdsByCode.get('D2')!,
            seatCode: 'D2',
            seatType: 'standard',
            unitPriceVnd: 150_000,
          },
        ],
      });

      const day19Res = await request(app)
        .get(`/api/v1/reports/revenue?from=2026-12-19&to=2026-12-19&movieId=${movieId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(day19Res.status).toBe(200);
      expect(day19Res.body.buckets).toEqual([
        {
          key: '2026-12-19',
          label: '19/12/2026',
          bookingsCount: 1,
          ticketsSold: 1,
          seatsRevenueVnd: 100_000,
          concessionsRevenueVnd: 0,
          totalRevenueVnd: 100_000,
        },
      ]);

      const day20Res = await request(app)
        .get(`/api/v1/reports/revenue?from=2026-12-20&to=2026-12-20&movieId=${movieId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(day20Res.status).toBe(200);
      expect(day20Res.body.buckets).toEqual([
        {
          key: '2026-12-20',
          label: '20/12/2026',
          bookingsCount: 1,
          ticketsSold: 1,
          seatsRevenueVnd: 150_000,
          concessionsRevenueVnd: 0,
          totalRevenueVnd: 150_000,
        },
      ]);

      const combinedRes = await request(app)
        .get(`/api/v1/reports/revenue?from=2026-12-19&to=2026-12-20&movieId=${movieId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(combinedRes.status).toBe(200);
      expect(combinedRes.body.summary).toEqual({
        totalBookings: 2,
        totalTicketsSold: 2,
        totalSeatsRevenueVnd: 250_000,
        totalConcessionsRevenueVnd: 0,
        totalRevenueVnd: 250_000,
      });
      expect(combinedRes.body.buckets).toHaveLength(2);

      const emptyRes = await request(app)
        .get('/api/v1/reports/revenue?from=2025-01-01&to=2025-01-02')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(emptyRes.status).toBe(200);
      expect(RevenueReportResponseSchema.parse(emptyRes.body)).toEqual({
        from: '2025-01-01',
        to: '2025-01-02',
        groupBy: 'day',
        summary: {
          totalBookings: 0,
          totalTicketsSold: 0,
          totalSeatsRevenueVnd: 0,
          totalConcessionsRevenueVnd: 0,
          totalRevenueVnd: 0,
        },
        buckets: [],
      });
    });
  });

  describe('GET /api/v1/reports/occupancy', () => {
    it('computes capacity-weighted occupancy across different room capacities, excludes inactive seats/non-confirmed bookings, and reflects cancellations', async () => {
      const movieId = await createTestMovie('Phim Lấp Đầy S3-14');

      // Room 1A: 10 active seats + 2 inactive seats (capacity MUST be 10)
      const screen10 = await createTestScreenWithSeats(SEED_IDS.cinemas.langDaiHoc, 'OCC-10', [
        ...buildSeatGrid('A', 10, { seatType: 'vip' }),
        ...buildSeatGrid('Z', 2, { gridRow: 1, seatType: 'standard', isActive: false }),
      ]);
      // Room 1B: 20 active seats (2 rows of 10)
      const screen20 = await createTestScreenWithSeats(SEED_IDS.cinemas.langDaiHoc, 'OCC-20', [
        ...buildSeatGrid('B', 10, { gridRow: 0, seatType: 'standard' }),
        ...buildSeatGrid('H', 10, { gridRow: 1, seatType: 'vip' }),
      ]);

      const showtime10 = await createTestShowtime({
        movieId,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screen10.screenId,
        startsAt: '2028-07-10T14:00:00+07:00',
        endsAt: '2028-07-10T16:00:00+07:00',
        status: 'on_sale',
      });
      const showtime20 = await createTestShowtime({
        movieId,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screen20.screenId,
        startsAt: '2028-07-10T19:00:00+07:00',
        endsAt: '2028-07-10T21:00:00+07:00',
        status: 'started',
      });

      // Showtime 1: 1 confirmed VIP seat (A1) + excluded pending_payment/cancelled/expired/refunded seats
      const booking1Id = await insertBooking({
        showtimeId: showtime10,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'confirmed',
        seats: [
          {
            seatId: screen10.seatIdsByCode.get('A1')!,
            seatCode: 'A1',
            seatType: 'vip',
            unitPriceVnd: 125_000,
          },
        ],
      });

      for (const [idx, nonConfirmedStatus] of (
        ['pending_payment', 'cancelled', 'expired', 'refunded'] as const
      ).entries()) {
        const seatCode = `A${idx + 2}`;
        await insertBooking({
          showtimeId: showtime10,
          cinemaId: SEED_IDS.cinemas.langDaiHoc,
          status: nonConfirmedStatus,
          seats: [
            {
              seatId: screen10.seatIdsByCode.get(seatCode)!,
              seatCode,
              seatType: 'vip',
              unitPriceVnd: 125_000,
            },
          ],
        });
      }

      // Showtime 2: 2 confirmed seats (H7 checked in, H8 not checked in)
      await insertBooking({
        showtimeId: showtime20,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'confirmed',
        seats: [
          {
            seatId: screen20.seatIdsByCode.get('H7')!,
            seatCode: 'H7',
            seatType: 'vip',
            unitPriceVnd: 135_000,
            checkedInAt: '2028-07-10T11:50:00Z',
            checkedInBy: SEED_IDS.users.staffLangDaiHoc,
          },
          {
            seatId: screen20.seatIdsByCode.get('H8')!,
            seatCode: 'H8',
            seatType: 'vip',
            unitPriceVnd: 135_000,
          },
        ],
      });

      const beforeCancelRes = await request(app)
        .get('/api/v1/reports/occupancy?from=2028-07-10&to=2028-07-10')
        .set('Authorization', `Bearer ${managerCinema1Token}`);
      expect(beforeCancelRes.status).toBe(200);
      expect(beforeCancelRes.headers['cache-control']).toBe('no-store');

      const parsedBefore = OccupancyReportResponseSchema.parse(beforeCancelRes.body);
      expect(parsedBefore).toMatchObject({
        from: '2028-07-10',
        to: '2028-07-10',
        totalShowtimes: 2,
        totalSeats: 30,
        totalSoldSeats: 3,
        averageOccupancyRate: 10,
      });
      expect(parsedBefore.items).toHaveLength(2);
      expect(parsedBefore.items[0]).toMatchObject({
        showtimeId: showtime10,
        screenId: screen10.screenId,
        totalSeats: 10,
        soldSeats: 1,
        occupancyRate: 10,
      });
      expect(parsedBefore.items[1]).toMatchObject({
        showtimeId: showtime20,
        screenId: screen20.screenId,
        totalSeats: 20,
        soldSeats: 2,
        occupancyRate: 10,
      });

      // Cancel Booking #1 -> weighted average drops to 2 / 30 = 6.67% (NOT unweighted (0+10)/2 = 5%)
      await db('bookings')
        .where({ id: booking1Id })
        .update({ status: 'cancelled', cancelled_at: new Date() });
      await db('booking_seats').where({ booking_id: booking1Id }).update({ status: 'cancelled' });

      const afterCancelRes = await request(app)
        .get('/api/v1/reports/occupancy?from=2028-07-10&to=2028-07-10')
        .set('Authorization', `Bearer ${managerCinema1Token}`);
      expect(afterCancelRes.status).toBe(200);

      const parsedAfter = OccupancyReportResponseSchema.parse(afterCancelRes.body);
      expect(parsedAfter).toMatchObject({
        totalShowtimes: 2,
        totalSeats: 30,
        totalSoldSeats: 2,
        averageOccupancyRate: 6.67,
      });
      expect(parsedAfter.items[0]).toMatchObject({
        showtimeId: showtime10,
        totalSeats: 10,
        soldSeats: 0,
        occupancyRate: 0,
      });
      expect(parsedAfter.items[1]).toMatchObject({
        showtimeId: showtime20,
        totalSeats: 20,
        soldSeats: 2,
        occupancyRate: 10,
      });
    });

    it('includes zero-ticket completed showtimes and excludes draft/cancelled showtimes', async () => {
      const movieId = await createTestMovie('Phim Suất 0 Vé S3-14');
      const screenSold = await createTestScreenWithSeats(
        SEED_IDS.cinemas.langDaiHoc,
        'OCC-ZERO-1',
        buildSeatGrid('A', 10),
      );
      const screenZero = await createTestScreenWithSeats(
        SEED_IDS.cinemas.langDaiHoc,
        'OCC-ZERO-2',
        buildSeatGrid('B', 15),
      );
      const screenDraft = await createTestScreenWithSeats(
        SEED_IDS.cinemas.langDaiHoc,
        'OCC-DRAFT',
        buildSeatGrid('C', 25),
      );
      const screenCancelled = await createTestScreenWithSeats(
        SEED_IDS.cinemas.langDaiHoc,
        'OCC-CANCEL',
        buildSeatGrid('D', 30),
      );

      const stSold = await createTestShowtime({
        movieId,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screenSold.screenId,
        startsAt: '2028-07-12T10:00:00+07:00',
        endsAt: '2028-07-12T12:00:00+07:00',
        status: 'on_sale',
      });
      const stZero = await createTestShowtime({
        movieId,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screenZero.screenId,
        startsAt: '2028-07-12T14:00:00+07:00',
        endsAt: '2028-07-12T16:00:00+07:00',
        status: 'completed',
      });
      await createTestShowtime({
        movieId,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screenDraft.screenId,
        startsAt: '2028-07-12T18:00:00+07:00',
        endsAt: '2028-07-12T20:00:00+07:00',
        status: 'draft',
      });
      await createTestShowtime({
        movieId,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screenCancelled.screenId,
        startsAt: '2028-07-12T20:30:00+07:00',
        endsAt: '2028-07-12T22:30:00+07:00',
        status: 'cancelled',
      });

      await insertBooking({
        showtimeId: stSold,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'confirmed',
        seats: [
          {
            seatId: screenSold.seatIdsByCode.get('A1')!,
            seatCode: 'A1',
            seatType: 'standard',
            unitPriceVnd: 80_000,
          },
          {
            seatId: screenSold.seatIdsByCode.get('A2')!,
            seatCode: 'A2',
            seatType: 'standard',
            unitPriceVnd: 80_000,
          },
        ],
      });

      const res = await request(app)
        .get('/api/v1/reports/occupancy?from=2028-07-12&to=2028-07-12')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);

      const parsed = OccupancyReportResponseSchema.parse(res.body);
      expect(parsed).toMatchObject({
        totalShowtimes: 2,
        totalSeats: 25,
        totalSoldSeats: 2,
        averageOccupancyRate: 8,
      });
      expect(parsed.items.map((item) => item.showtimeId)).toEqual([stSold, stZero]);
      expect(parsed.items[1]).toMatchObject({
        showtimeId: stZero,
        totalSeats: 15,
        soldSeats: 0,
        occupancyRate: 0,
      });
    });

    it('matches admin and manager results across two cinemas and enforces movieId and RBAC cinema scoping', async () => {
      const movie1Id = await createTestMovie('Phim Rạp 1 S3-14');
      const movie2Id = await createTestMovie('Phim Rạp 2 S3-14');

      const screenC1A = await createTestScreenWithSeats(
        SEED_IDS.cinemas.langDaiHoc,
        'OCC-C1A',
        buildSeatGrid('A', 10),
      );
      const screenC1B = await createTestScreenWithSeats(
        SEED_IDS.cinemas.langDaiHoc,
        'OCC-C1B',
        buildSeatGrid('B', 20),
      );
      const screenC2 = await createTestScreenWithSeats(
        SEED_IDS.cinemas.tanPhu,
        'OCC-C2',
        buildSeatGrid('C', 15),
      );

      const stC1A = await createTestShowtime({
        movieId: movie1Id,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screenC1A.screenId,
        startsAt: '2028-08-15T14:00:00+07:00',
        endsAt: '2028-08-15T16:00:00+07:00',
        status: 'on_sale',
      });
      const stC1B = await createTestShowtime({
        movieId: movie1Id,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screenC1B.screenId,
        startsAt: '2028-08-15T18:00:00+07:00',
        endsAt: '2028-08-15T20:00:00+07:00',
        status: 'started',
      });
      const stC2 = await createTestShowtime({
        movieId: movie2Id,
        cinemaId: SEED_IDS.cinemas.tanPhu,
        screenId: screenC2.screenId,
        startsAt: '2028-08-15T19:00:00+07:00',
        endsAt: '2028-08-15T21:00:00+07:00',
        status: 'completed',
      });

      await insertBooking({
        showtimeId: stC1A,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'confirmed',
        seats: [
          {
            seatId: screenC1A.seatIdsByCode.get('A1')!,
            seatCode: 'A1',
            seatType: 'standard',
            unitPriceVnd: 90_000,
          },
        ],
      });
      await insertBooking({
        showtimeId: stC1B,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'confirmed',
        seats: ['B1', 'B2'].map((code) => ({
          seatId: screenC1B.seatIdsByCode.get(code)!,
          seatCode: code,
          seatType: 'standard',
          unitPriceVnd: 90_000,
        })),
      });
      await insertBooking({
        showtimeId: stC2,
        cinemaId: SEED_IDS.cinemas.tanPhu,
        status: 'confirmed',
        seats: ['C1', 'C2', 'C3'].map((code) => ({
          seatId: screenC2.seatIdsByCode.get(code)!,
          seatCode: code,
          seatType: 'standard',
          unitPriceVnd: 95_000,
        })),
      });

      // Admin chain-wide (both cinemas: 6 / 45 = 13.33%)
      const adminAllRes = await request(app)
        .get('/api/v1/reports/occupancy?from=2028-08-15&to=2028-08-15')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminAllRes.status).toBe(200);
      expect(OccupancyReportResponseSchema.parse(adminAllRes.body)).toMatchObject({
        totalShowtimes: 3,
        totalSeats: 45,
        totalSoldSeats: 6,
        averageOccupancyRate: 13.33,
      });

      // Compare Admin(cinemaId=langDaiHoc) vs Manager(langDaiHoc) with & without cinemaId
      const adminC1Res = await request(app)
        .get(
          `/api/v1/reports/occupancy?from=2028-08-15&to=2028-08-15&cinemaId=${SEED_IDS.cinemas.langDaiHoc}`,
        )
        .set('Authorization', `Bearer ${adminToken}`);
      const manager1NoParamRes = await request(app)
        .get('/api/v1/reports/occupancy?from=2028-08-15&to=2028-08-15')
        .set('Authorization', `Bearer ${managerCinema1Token}`);
      const manager1WithParamRes = await request(app)
        .get(
          `/api/v1/reports/occupancy?from=2028-08-15&to=2028-08-15&cinemaId=${SEED_IDS.cinemas.langDaiHoc}`,
        )
        .set('Authorization', `Bearer ${managerCinema1Token}`);

      expect(adminC1Res.status).toBe(200);
      expect(manager1NoParamRes.status).toBe(200);
      expect(manager1WithParamRes.status).toBe(200);
      expect(manager1NoParamRes.body).toEqual(adminC1Res.body);
      expect(manager1WithParamRes.body).toEqual(adminC1Res.body);
      expect(adminC1Res.body).toMatchObject({
        totalShowtimes: 2,
        totalSeats: 30,
        totalSoldSeats: 3,
        averageOccupancyRate: 10,
      });

      // Compare Admin(cinemaId=tanPhu) vs Manager(tanPhu) with & without cinemaId
      const adminC2Res = await request(app)
        .get(
          `/api/v1/reports/occupancy?from=2028-08-15&to=2028-08-15&cinemaId=${SEED_IDS.cinemas.tanPhu}`,
        )
        .set('Authorization', `Bearer ${adminToken}`);
      const manager2NoParamRes = await request(app)
        .get('/api/v1/reports/occupancy?from=2028-08-15&to=2028-08-15')
        .set('Authorization', `Bearer ${managerCinema2Token}`);
      const manager2WithParamRes = await request(app)
        .get(
          `/api/v1/reports/occupancy?from=2028-08-15&to=2028-08-15&cinemaId=${SEED_IDS.cinemas.tanPhu}`,
        )
        .set('Authorization', `Bearer ${managerCinema2Token}`);

      expect(adminC2Res.status).toBe(200);
      expect(manager2NoParamRes.status).toBe(200);
      expect(manager2WithParamRes.status).toBe(200);
      expect(manager2NoParamRes.body).toEqual(adminC2Res.body);
      expect(manager2WithParamRes.body).toEqual(adminC2Res.body);
      expect(adminC2Res.body).toMatchObject({
        totalShowtimes: 1,
        totalSeats: 15,
        totalSoldSeats: 3,
        averageOccupancyRate: 20,
      });

      // Cross-cinema queries by managers are forbidden (403)
      const m1Cross = await request(app)
        .get(
          `/api/v1/reports/occupancy?from=2028-08-15&to=2028-08-15&cinemaId=${SEED_IDS.cinemas.tanPhu}`,
        )
        .set('Authorization', `Bearer ${managerCinema1Token}`);
      expect(m1Cross.status).toBe(403);
      expect(m1Cross.body.error.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');

      const m2Cross = await request(app)
        .get(
          `/api/v1/reports/occupancy?from=2028-08-15&to=2028-08-15&cinemaId=${SEED_IDS.cinemas.langDaiHoc}`,
        )
        .set('Authorization', `Bearer ${managerCinema2Token}`);
      expect(m2Cross.status).toBe(403);
      expect(m2Cross.body.error.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');

      // Filter by movieId
      const byMovieRes = await request(app)
        .get(`/api/v1/reports/occupancy?from=2028-08-15&to=2028-08-15&movieId=${movie2Id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(byMovieRes.status).toBe(200);
      expect(byMovieRes.body).toEqual(adminC2Res.body);
    });

    it('handles Vietnam midnight boundaries, empty date ranges, and screens with zero active seats', async () => {
      const movieId = await createTestMovie('Phim Ranh Giới Ngày & 0 Ghế S3-14');
      const screen2 = await createTestScreenWithSeats(
        SEED_IDS.cinemas.langDaiHoc,
        'OCC-TZ-2',
        buildSeatGrid('D', 2),
      );
      const screen4 = await createTestScreenWithSeats(
        SEED_IDS.cinemas.langDaiHoc,
        'OCC-TZ-4',
        buildSeatGrid('E', 4),
      );
      const screenEmpty = await createTestScreenWithSeats(
        SEED_IDS.cinemas.langDaiHoc,
        'OCC-EMPTY-SEATS',
        [],
      );

      // 2028-09-19 23:30+07:00 == 2028-09-19 16:30Z (VN Sep 19)
      const stSep19 = await createTestShowtime({
        movieId,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screen2.screenId,
        startsAt: '2028-09-19T23:30:00+07:00',
        endsAt: '2028-09-20T01:30:00+07:00',
        status: 'completed',
      });

      // 2028-09-20 00:30+07:00 == 2028-09-19 17:30Z (still UTC Sep 19, VN Sep 20!)
      const stSep20 = await createTestShowtime({
        movieId,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screen4.screenId,
        startsAt: '2028-09-20T00:30:00+07:00',
        endsAt: '2028-09-20T02:30:00+07:00',
        status: 'completed',
      });

      // Screen with 0 active seats on separate date
      const stZeroCapacity = await createTestShowtime({
        movieId,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: screenEmpty.screenId,
        startsAt: '2028-10-10T10:00:00+07:00',
        endsAt: '2028-10-10T12:00:00+07:00',
        status: 'on_sale',
      });

      await insertBooking({
        showtimeId: stSep20,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        status: 'confirmed',
        seats: [
          {
            seatId: screen4.seatIdsByCode.get('E1')!,
            seatCode: 'E1',
            seatType: 'standard',
            unitPriceVnd: 100_000,
          },
        ],
      });

      const sep20OnlyRes = await request(app)
        .get('/api/v1/reports/occupancy?from=2028-09-20&to=2028-09-20')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(sep20OnlyRes.status).toBe(200);
      expect(OccupancyReportResponseSchema.parse(sep20OnlyRes.body)).toMatchObject({
        totalShowtimes: 1,
        totalSeats: 4,
        totalSoldSeats: 1,
        averageOccupancyRate: 25,
      });
      expect(sep20OnlyRes.body.items[0].showtimeId).toBe(stSep20);

      const bothDaysRes = await request(app)
        .get('/api/v1/reports/occupancy?from=2028-09-19&to=2028-09-20')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(bothDaysRes.status).toBe(200);
      expect(bothDaysRes.body).toMatchObject({
        totalShowtimes: 2,
        totalSeats: 6,
        totalSoldSeats: 1,
        averageOccupancyRate: 16.67,
      });
      expect(bothDaysRes.body.items.map((item: { showtimeId: string }) => item.showtimeId)).toEqual(
        [stSep19, stSep20],
      );

      const zeroCapRes = await request(app)
        .get('/api/v1/reports/occupancy?from=2028-10-10&to=2028-10-10')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(zeroCapRes.status).toBe(200);
      expect(OccupancyReportResponseSchema.parse(zeroCapRes.body)).toMatchObject({
        totalShowtimes: 1,
        totalSeats: 0,
        totalSoldSeats: 0,
        averageOccupancyRate: 0,
      });
      expect(zeroCapRes.body.items[0]).toMatchObject({
        showtimeId: stZeroCapacity,
        totalSeats: 0,
        soldSeats: 0,
        occupancyRate: 0,
      });

      const emptyRes = await request(app)
        .get('/api/v1/reports/occupancy?from=2025-01-01&to=2025-01-02')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(emptyRes.status).toBe(200);
      expect(OccupancyReportResponseSchema.parse(emptyRes.body)).toEqual({
        from: '2025-01-01',
        to: '2025-01-02',
        totalShowtimes: 0,
        totalSeats: 0,
        totalSoldSeats: 0,
        averageOccupancyRate: 0,
        items: [],
      });
    });
  });
});
