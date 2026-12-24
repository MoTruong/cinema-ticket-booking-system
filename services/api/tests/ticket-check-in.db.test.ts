import { CheckInTicketResponseSchema } from '@ctbs/shared';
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
// Fixed deterministic clock: 10 minutes before the primary showtime starts.
const FIXED_NOW = new Date('2028-03-10T12:20:00.000Z');

const TEST_IDS = {
  showtimeOpen: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01',
  showtimeOtherSameCinema: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee02',
  showtimeOtherCinema: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee03',
  showtimeTooEarly: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee04',
  showtimeEnded: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee05',
  showtimeStarted: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee06',
  showtimeCompleted: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee07',
  showtimeCancelled: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee08',
  showtimeDraft: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee09',
  bookingConfirmed: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee11',
  bookingCouple: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee12',
  bookingOtherShowtime: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee13',
  bookingOtherCinema: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee14',
  bookingCancelled: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee15',
  bookingUnpaidWithQr: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee16',
  bookingUnpaidNoQr: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee17',
  bookingStarted: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee18',
  bookingTooEarly: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee19',
  bookingEnded: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee20',
  bookingCompleted: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee21',
  bookingCancelledShowtime: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee22',
  bookingDraftShowtime: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee23',
  bookingManagerCheckIn: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee24',
  bookingAdminCheckIn: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee25',
} as const;

const ALL_SHOWTIME_IDS = [
  TEST_IDS.showtimeOpen,
  TEST_IDS.showtimeOtherSameCinema,
  TEST_IDS.showtimeOtherCinema,
  TEST_IDS.showtimeTooEarly,
  TEST_IDS.showtimeEnded,
  TEST_IDS.showtimeStarted,
  TEST_IDS.showtimeCompleted,
  TEST_IDS.showtimeCancelled,
  TEST_IDS.showtimeDraft,
];

const QR_CODES = {
  concurrentA1: 'QR-CNM-CHK001-A1',
  coupleH1: 'QR-CNM-CHK002-H1',
  coupleH2: 'QR-CNM-CHK002-H2',
  otherShowtimeA2: 'QR-CNM-CHK003-A2',
  otherCinemaA1: 'QR-CNM-CHK004-A1',
  cancelledA3: 'QR-CNM-CHK005-A3',
  unpaidWithQrA4: 'QR-CNM-CHK006-A4',
  startedA1: 'QR-CNM-CHK007-A1',
  tooEarlyA1: 'QR-CNM-CHK008-A1',
  endedA1: 'QR-CNM-CHK009-A1',
  completedA1: 'QR-CNM-CHK010-A1',
  cancelledShowtimeA1: 'QR-CNM-CHK011-A1',
  draftShowtimeA1: 'QR-CNM-CHK012-A1',
  managerB1: 'QR-CNM-CHK013-B1',
  adminB2: 'QR-CNM-CHK014-B2',
} as const;

describe.skipIf(!hasTestDatabase)(
  'POST /api/v1/tickets/check-in (PostgreSQL 17 integration)',
  () => {
    let db: Knex;
    let app: Express;
    let authConfig: AuthConfig;
    let staffLangDaiHocToken: string;
    let managerLangDaiHocToken: string;
    let staffTanPhuToken: string;
    let adminToken: string;
    let customerToken: string;
    let langDaiHocSeatIds: Map<string, string>;
    let tanPhuSeatIds: Map<string, string>;

    async function cleanupTestData(): Promise<void> {
      await db('seat_holds').whereIn('showtime_id', ALL_SHOWTIME_IDS).del();
      await db('bookings').whereIn('showtime_id', ALL_SHOWTIME_IDS).del();
      await db('showtimes').whereIn('id', ALL_SHOWTIME_IDS).del();
    }

    beforeAll(async () => {
      if (!process.env.SEED_DEMO_PASSWORD) {
        process.env.SEED_DEMO_PASSWORD = 'TestDemoPassword123!';
      }

      db = createDbClient('test');
      await db.migrate.latest();
      await db.seed.run();
      await cleanupTestData();

      const [ldhSeats, tpSeats] = await Promise.all([
        db<{ id: string; seat_code: string }>('seats')
          .select('id', 'seat_code')
          .where('screen_id', SEED_IDS.screens.langDaiHocRoom1),
        db<{ id: string; seat_code: string }>('seats')
          .select('id', 'seat_code')
          .where('screen_id', SEED_IDS.screens.tanPhuRoom1),
      ]);
      langDaiHocSeatIds = new Map(ldhSeats.map((row) => [row.seat_code, row.id]));
      tanPhuSeatIds = new Map(tpSeats.map((row) => [row.seat_code, row.id]));

      // Insert non-overlapping showtimes across screens and days.
      await db('showtimes').insert([
        {
          id: TEST_IDS.showtimeOpen,
          movie_id: SEED_IDS.movies.hanhTrinhNganHa,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: '2028-03-10T12:30:00.000Z',
          ends_at: '2028-03-10T15:00:00.000Z',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
        {
          id: TEST_IDS.showtimeOtherSameCinema,
          movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: '2028-03-11T12:30:00.000Z',
          ends_at: '2028-03-11T15:00:00.000Z',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
        {
          id: TEST_IDS.showtimeOtherCinema,
          movie_id: SEED_IDS.movies.hanhTrinhNganHa,
          cinema_id: SEED_IDS.cinemas.tanPhu,
          screen_id: SEED_IDS.screens.tanPhuRoom1,
          format: '2D',
          starts_at: '2028-03-10T12:30:00.000Z',
          ends_at: '2028-03-10T15:00:00.000Z',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerTanPhu,
        },
        {
          id: TEST_IDS.showtimeTooEarly,
          movie_id: SEED_IDS.movies.hanhTrinhNganHa,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: '2028-03-10T16:00:00.000Z',
          ends_at: '2028-03-10T18:30:00.000Z',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
        {
          id: TEST_IDS.showtimeEnded,
          movie_id: SEED_IDS.movies.hanhTrinhNganHa,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: '2028-03-10T08:00:00.000Z',
          ends_at: '2028-03-10T10:30:00.000Z',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
        {
          id: TEST_IDS.showtimeStarted,
          movie_id: SEED_IDS.movies.hanhTrinhNganHa,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: '2028-03-12T12:00:00.000Z',
          ends_at: '2028-03-12T14:30:00.000Z',
          status: 'started',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
        {
          id: TEST_IDS.showtimeCompleted,
          movie_id: SEED_IDS.movies.hanhTrinhNganHa,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: '2028-03-13T12:00:00.000Z',
          ends_at: '2028-03-13T14:30:00.000Z',
          status: 'completed',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
        {
          id: TEST_IDS.showtimeCancelled,
          movie_id: SEED_IDS.movies.hanhTrinhNganHa,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: '2028-03-14T12:00:00.000Z',
          ends_at: '2028-03-14T14:30:00.000Z',
          status: 'cancelled',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
        {
          id: TEST_IDS.showtimeDraft,
          movie_id: SEED_IDS.movies.hanhTrinhNganHa,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: '2028-03-15T12:00:00.000Z',
          ends_at: '2028-03-15T14:30:00.000Z',
          status: 'draft',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
      ]);

      const confirmedAt = '2028-03-10T10:00:00.000Z';
      await db('bookings').insert([
        {
          id: TEST_IDS.bookingConfirmed,
          booking_code: 'CNM-CHK001',
          showtime_id: TEST_IDS.showtimeOpen,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: SEED_IDS.users.customer,
          customer_name: 'Nguyen Van A',
          customer_email: 'a@example.com',
          customer_phone: '0901112223',
          status: 'confirmed',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          confirmed_at: confirmedAt,
        },
        {
          id: TEST_IDS.bookingCouple,
          booking_code: 'CNM-CHK002',
          showtime_id: TEST_IDS.showtimeOpen,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Tran Couple',
          customer_email: 'couple@example.com',
          customer_phone: '0902223334',
          status: 'confirmed',
          seats_total_vnd: 220000,
          concessions_total_vnd: 0,
          total_amount_vnd: 220000,
          confirmed_at: confirmedAt,
        },
        {
          id: TEST_IDS.bookingOtherShowtime,
          booking_code: 'CNM-CHK003',
          showtime_id: TEST_IDS.showtimeOtherSameCinema,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Other Showtime Guest',
          customer_email: 'other@example.com',
          customer_phone: '0903334445',
          status: 'confirmed',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          confirmed_at: confirmedAt,
        },
        {
          id: TEST_IDS.bookingOtherCinema,
          booking_code: 'CNM-CHK004',
          showtime_id: TEST_IDS.showtimeOtherCinema,
          cinema_id: SEED_IDS.cinemas.tanPhu,
          user_id: null,
          customer_name: 'Tan Phu Guest',
          customer_email: 'tanphu@example.com',
          customer_phone: '0904445556',
          status: 'confirmed',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          confirmed_at: confirmedAt,
        },
        {
          id: TEST_IDS.bookingCancelled,
          booking_code: 'CNM-CHK005',
          showtime_id: TEST_IDS.showtimeOpen,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Cancelled Guest',
          customer_email: 'cancel@example.com',
          customer_phone: '0905556667',
          status: 'cancelled',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          cancelled_at: confirmedAt,
        },
        {
          id: TEST_IDS.bookingUnpaidWithQr,
          booking_code: 'CNM-CHK006',
          showtime_id: TEST_IDS.showtimeOpen,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Unpaid Guest',
          customer_email: 'unpaid@example.com',
          customer_phone: '0906667778',
          status: 'pending_payment',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
        },
        {
          id: TEST_IDS.bookingUnpaidNoQr,
          booking_code: 'CNM-CHK006B',
          showtime_id: TEST_IDS.showtimeOpen,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Unpaid No QR',
          customer_email: 'unpaid2@example.com',
          customer_phone: '0906667779',
          status: 'pending_payment',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
        },
        {
          id: TEST_IDS.bookingStarted,
          booking_code: 'CNM-CHK007',
          showtime_id: TEST_IDS.showtimeStarted,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Started Guest',
          customer_email: 'started@example.com',
          customer_phone: '0907778889',
          status: 'confirmed',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          confirmed_at: confirmedAt,
        },
        {
          id: TEST_IDS.bookingTooEarly,
          booking_code: 'CNM-CHK008',
          showtime_id: TEST_IDS.showtimeTooEarly,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Early Guest',
          customer_email: 'early@example.com',
          customer_phone: '0908889990',
          status: 'confirmed',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          confirmed_at: confirmedAt,
        },
        {
          id: TEST_IDS.bookingEnded,
          booking_code: 'CNM-CHK009',
          showtime_id: TEST_IDS.showtimeEnded,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Ended Guest',
          customer_email: 'ended@example.com',
          customer_phone: '0909990001',
          status: 'confirmed',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          confirmed_at: confirmedAt,
        },
        {
          id: TEST_IDS.bookingCompleted,
          booking_code: 'CNM-CHK010',
          showtime_id: TEST_IDS.showtimeCompleted,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Completed Guest',
          customer_email: 'completed@example.com',
          customer_phone: '0909990002',
          status: 'confirmed',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          confirmed_at: confirmedAt,
        },
        {
          id: TEST_IDS.bookingCancelledShowtime,
          booking_code: 'CNM-CHK011',
          showtime_id: TEST_IDS.showtimeCancelled,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Cancelled Show Guest',
          customer_email: 'cshow@example.com',
          customer_phone: '0909990003',
          status: 'confirmed',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          confirmed_at: confirmedAt,
        },
        {
          id: TEST_IDS.bookingDraftShowtime,
          booking_code: 'CNM-CHK012',
          showtime_id: TEST_IDS.showtimeDraft,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Draft Show Guest',
          customer_email: 'dshow@example.com',
          customer_phone: '0909990004',
          status: 'confirmed',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          confirmed_at: confirmedAt,
        },
        {
          id: TEST_IDS.bookingManagerCheckIn,
          booking_code: 'CNM-CHK013',
          showtime_id: TEST_IDS.showtimeOpen,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Manager Test Guest',
          customer_email: 'mgr@example.com',
          customer_phone: '0909990005',
          status: 'confirmed',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          confirmed_at: confirmedAt,
        },
        {
          id: TEST_IDS.bookingAdminCheckIn,
          booking_code: 'CNM-CHK014',
          showtime_id: TEST_IDS.showtimeOpen,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          user_id: null,
          customer_name: 'Admin Test Guest',
          customer_email: 'adm@example.com',
          customer_phone: '0909990006',
          status: 'confirmed',
          seats_total_vnd: 75000,
          concessions_total_vnd: 0,
          total_amount_vnd: 75000,
          confirmed_at: confirmedAt,
        },
      ]);

      await db('booking_seats').insert([
        {
          booking_id: TEST_IDS.bookingConfirmed,
          showtime_id: TEST_IDS.showtimeOpen,
          seat_id: langDaiHocSeatIds.get('A1')!,
          seat_code_snapshot: 'A1',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: QR_CODES.concurrentA1,
        },
        {
          booking_id: TEST_IDS.bookingCouple,
          showtime_id: TEST_IDS.showtimeOpen,
          seat_id: langDaiHocSeatIds.get('H1')!,
          seat_code_snapshot: 'H1',
          seat_type_snapshot: 'couple',
          unit_price_vnd: 110000,
          status: 'confirmed',
          ticket_qr_code: QR_CODES.coupleH1,
        },
        {
          booking_id: TEST_IDS.bookingCouple,
          showtime_id: TEST_IDS.showtimeOpen,
          seat_id: langDaiHocSeatIds.get('H2')!,
          seat_code_snapshot: 'H2',
          seat_type_snapshot: 'couple',
          unit_price_vnd: 110000,
          status: 'confirmed',
          ticket_qr_code: QR_CODES.coupleH2,
        },
        {
          booking_id: TEST_IDS.bookingOtherShowtime,
          showtime_id: TEST_IDS.showtimeOtherSameCinema,
          seat_id: langDaiHocSeatIds.get('A2')!,
          seat_code_snapshot: 'A2',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: QR_CODES.otherShowtimeA2,
        },
        {
          booking_id: TEST_IDS.bookingOtherCinema,
          showtime_id: TEST_IDS.showtimeOtherCinema,
          seat_id: tanPhuSeatIds.get('A1')!,
          seat_code_snapshot: 'A1',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: QR_CODES.otherCinemaA1,
        },
        {
          booking_id: TEST_IDS.bookingCancelled,
          showtime_id: TEST_IDS.showtimeOpen,
          seat_id: langDaiHocSeatIds.get('A3')!,
          seat_code_snapshot: 'A3',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'cancelled',
          ticket_qr_code: QR_CODES.cancelledA3,
        },
        {
          booking_id: TEST_IDS.bookingUnpaidWithQr,
          showtime_id: TEST_IDS.showtimeOpen,
          seat_id: langDaiHocSeatIds.get('A4')!,
          seat_code_snapshot: 'A4',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'pending_payment',
          ticket_qr_code: QR_CODES.unpaidWithQrA4,
        },
        {
          booking_id: TEST_IDS.bookingUnpaidNoQr,
          showtime_id: TEST_IDS.showtimeOpen,
          seat_id: langDaiHocSeatIds.get('A5')!,
          seat_code_snapshot: 'A5',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'pending_payment',
          ticket_qr_code: null,
        },
        {
          booking_id: TEST_IDS.bookingStarted,
          showtime_id: TEST_IDS.showtimeStarted,
          seat_id: langDaiHocSeatIds.get('A1')!,
          seat_code_snapshot: 'A1',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: QR_CODES.startedA1,
        },
        {
          booking_id: TEST_IDS.bookingTooEarly,
          showtime_id: TEST_IDS.showtimeTooEarly,
          seat_id: langDaiHocSeatIds.get('A1')!,
          seat_code_snapshot: 'A1',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: QR_CODES.tooEarlyA1,
        },
        {
          booking_id: TEST_IDS.bookingEnded,
          showtime_id: TEST_IDS.showtimeEnded,
          seat_id: langDaiHocSeatIds.get('A1')!,
          seat_code_snapshot: 'A1',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: QR_CODES.endedA1,
        },
        {
          booking_id: TEST_IDS.bookingCompleted,
          showtime_id: TEST_IDS.showtimeCompleted,
          seat_id: langDaiHocSeatIds.get('A1')!,
          seat_code_snapshot: 'A1',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: QR_CODES.completedA1,
        },
        {
          booking_id: TEST_IDS.bookingCancelledShowtime,
          showtime_id: TEST_IDS.showtimeCancelled,
          seat_id: langDaiHocSeatIds.get('A1')!,
          seat_code_snapshot: 'A1',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: QR_CODES.cancelledShowtimeA1,
        },
        {
          booking_id: TEST_IDS.bookingDraftShowtime,
          showtime_id: TEST_IDS.showtimeDraft,
          seat_id: langDaiHocSeatIds.get('A1')!,
          seat_code_snapshot: 'A1',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: QR_CODES.draftShowtimeA1,
        },
        {
          booking_id: TEST_IDS.bookingManagerCheckIn,
          showtime_id: TEST_IDS.showtimeOpen,
          seat_id: langDaiHocSeatIds.get('B1')!,
          seat_code_snapshot: 'B1',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: QR_CODES.managerB1,
        },
        {
          booking_id: TEST_IDS.bookingAdminCheckIn,
          showtime_id: TEST_IDS.showtimeOpen,
          seat_id: langDaiHocSeatIds.get('B2')!,
          seat_code_snapshot: 'B2',
          seat_type_snapshot: 'standard',
          unit_price_vnd: 75000,
          status: 'confirmed',
          ticket_qr_code: QR_CODES.adminB2,
        },
      ]);

      authConfig = loadAuthConfig({
        NODE_ENV: 'test',
        JWT_SECRET: TEST_SECRET,
        JWT_ISSUER: 'cinema-ticket-booking-system',
        JWT_AUDIENCE: 'cinema-ticket-booking-web',
        CORS_ORIGIN: 'http://localhost:5173',
      });

      [staffLangDaiHocToken, managerLangDaiHocToken, staffTanPhuToken, adminToken, customerToken] =
        await Promise.all([
          signAccessToken(
            {
              userId: SEED_IDS.users.staffLangDaiHoc,
              role: 'staff',
              cinemaId: SEED_IDS.cinemas.langDaiHoc,
            },
            authConfig,
          ).then((r) => r.token),
          signAccessToken(
            {
              userId: SEED_IDS.users.managerLangDaiHoc,
              role: 'manager',
              cinemaId: SEED_IDS.cinemas.langDaiHoc,
            },
            authConfig,
          ).then((r) => r.token),
          signAccessToken(
            {
              userId: SEED_IDS.users.staffTanPhu,
              role: 'staff',
              cinemaId: SEED_IDS.cinemas.tanPhu,
            },
            authConfig,
          ).then((r) => r.token),
          signAccessToken(
            { userId: SEED_IDS.users.admin, role: 'admin', cinemaId: null },
            authConfig,
          ).then((r) => r.token),
          signAccessToken(
            { userId: SEED_IDS.users.customer, role: 'customer', cinemaId: null },
            authConfig,
          ).then((r) => r.token),
        ]);

      const env = parseApiEnv({
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        CORS_ORIGIN: 'http://localhost:5173',
        RATE_LIMIT_MAX: '500',
      });

      app = createApp({
        env,
        authConfig,
        logger: createLogger({ level: 'silent' }),
        database: db,
        bookingClock: () => FIXED_NOW,
      });
    });

    afterAll(async () => {
      if (db) {
        await cleanupTestData();
        await db.destroy();
      }
    });

    it('allows concurrent check-in of the same ticket strictly once (one 200 and one 409) and updates attendees summary', async () => {
      const [res1, res2] = await Promise.all([
        request(app)
          .post('/api/v1/tickets/check-in')
          .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
          .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.concurrentA1 }),
        request(app)
          .post('/api/v1/tickets/check-in')
          .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
          .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.concurrentA1 }),
      ]);

      const responses = [res1, res2];
      const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);

      const okRes = responses.find((r) => r.status === 200)!;
      const conflictRes = responses.find((r) => r.status === 409)!;

      expect(okRes.headers['cache-control']).toBe('no-store');
      expect(CheckInTicketResponseSchema.safeParse(okRes.body).success).toBe(true);
      expect(okRes.body).toMatchObject({
        bookingCode: 'CNM-CHK001',
        showtimeId: TEST_IDS.showtimeOpen,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        seatCode: 'A1',
        seatType: 'standard',
        checkedInBy: SEED_IDS.users.staffLangDaiHoc,
      });
      expect(conflictRes.body.error.code).toBe('TICKET_ALREADY_CHECKED_IN');

      const seatRow = await db('booking_seats')
        .where('ticket_qr_code', QR_CODES.concurrentA1)
        .first();
      expect(seatRow.checked_in_at).not.toBeNull();
      expect(seatRow.checked_in_by).toBe(SEED_IDS.users.staffLangDaiHoc);

      const attendeesRes = await request(app)
        .get(`/api/v1/showtimes/${TEST_IDS.showtimeOpen}/attendees`)
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`);
      expect(attendeesRes.status).toBe(200);
      expect(attendeesRes.body.summary.checkedInCount).toBe(1);
    });

    it('rejects ticket belonging to another showtime in the same cinema with 422 without modifying DB', async () => {
      const res = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.otherShowtimeA2 });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('TICKET_SHOWTIME_MISMATCH');

      const seatRow = await db('booking_seats')
        .where('ticket_qr_code', QR_CODES.otherShowtimeA2)
        .first();
      expect(seatRow.checked_in_at).toBeNull();
    });

    it('enforces cinema scope for staff across showtimes and tickets, while allowing manager and admin', async () => {
      const forbiddenShowtime = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffTanPhuToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.managerB1 });
      expect(forbiddenShowtime.status).toBe(403);
      expect(forbiddenShowtime.body.error.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');

      const forbiddenTicket = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffTanPhuToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOtherCinema, ticketQrCode: QR_CODES.managerB1 });
      expect(forbiddenTicket.status).toBe(403);
      expect(forbiddenTicket.body.error.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');

      const customerForbidden = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.managerB1 });
      expect(customerForbidden.status).toBe(403);

      const managerOk = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${managerLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.managerB1 });
      expect(managerOk.status).toBe(200);
      expect(managerOk.body.checkedInBy).toBe(SEED_IDS.users.managerLangDaiHoc);

      const adminOk = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.adminB2 });
      expect(adminOk.status).toBe(200);
      expect(adminOk.body.checkedInBy).toBe(SEED_IDS.users.admin);

      const adminOtherCinemaOk = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOtherCinema, ticketQrCode: QR_CODES.otherCinemaA1 });
      expect(adminOtherCinemaOk.status).toBe(200);
    });

    it('rejects cancelled and unpaid bookings without modifying DB', async () => {
      const cancelledRes = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.cancelledA3 });
      expect(cancelledRes.status).toBe(409);
      expect(cancelledRes.body.error.code).toBe('TICKET_CANCELLED');

      const unpaidRes = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.unpaidWithQrA4 });
      expect(unpaidRes.status).toBe(409);
      expect(unpaidRes.body.error.code).toBe('BOOKING_NOT_CONFIRMED');

      const missingQrRes = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: 'QR-CNM-UNPAIDNOQR' });
      expect(missingQrRes.status).toBe(404);
      expect(missingQrRes.body.error.code).toBe('TICKET_NOT_FOUND');

      const [cancelledRow, unpaidRow] = await Promise.all([
        db('booking_seats').where('ticket_qr_code', QR_CODES.cancelledA3).first(),
        db('booking_seats').where('ticket_qr_code', QR_CODES.unpaidWithQrA4).first(),
      ]);
      expect(cancelledRow.checked_in_at).toBeNull();
      expect(unpaidRow.checked_in_at).toBeNull();
    });

    it('enforces check-in time window and showtime lifecycle status', async () => {
      const tooEarly = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeTooEarly, ticketQrCode: QR_CODES.tooEarlyA1 });
      expect(tooEarly.status).toBe(409);
      expect(tooEarly.body.error.code).toBe('CHECK_IN_WINDOW_NOT_OPEN');

      const ended = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeEnded, ticketQrCode: QR_CODES.endedA1 });
      expect(ended.status).toBe(409);
      expect(ended.body.error.code).toBe('CHECK_IN_WINDOW_CLOSED');

      const startedOk = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeStarted, ticketQrCode: QR_CODES.startedA1 });
      expect(startedOk.status).toBe(200);

      const completed = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeCompleted, ticketQrCode: QR_CODES.completedA1 });
      expect(completed.status).toBe(409);
      expect(completed.body.error.code).toBe('SHOWTIME_ALREADY_COMPLETED');

      const cancelledShowtime = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({
          showtimeId: TEST_IDS.showtimeCancelled,
          ticketQrCode: QR_CODES.cancelledShowtimeA1,
        });
      expect(cancelledShowtime.status).toBe(409);
      expect(cancelledShowtime.body.error.code).toBe('SHOWTIME_CANCELLED');

      const draftShowtime = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeDraft, ticketQrCode: QR_CODES.draftShowtimeA1 });
      expect(draftShowtime.status).toBe(409);
      expect(draftShowtime.body.error.code).toBe('SHOWTIME_NOT_OPEN_FOR_CHECK_IN');
    });

    it('checks in two couple seats from the same booking independently', async () => {
      const h1First = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.coupleH1 });
      expect(h1First.status).toBe(200);
      expect(h1First.body.seatCode).toBe('H1');
      expect(h1First.body.seatType).toBe('couple');

      const h2Before = await db('booking_seats').where('ticket_qr_code', QR_CODES.coupleH2).first();
      expect(h2Before.checked_in_at).toBeNull();

      const h1Duplicate = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.coupleH1 });
      expect(h1Duplicate.status).toBe(409);
      expect(h1Duplicate.body.error.code).toBe('TICKET_ALREADY_CHECKED_IN');

      const h2First = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.coupleH2 });
      expect(h2First.status).toBe(200);
      expect(h2First.body.seatCode).toBe('H2');
      expect(h2First.body.seatType).toBe('couple');

      const [h1Row, h2Row] = await Promise.all([
        db('booking_seats').where('ticket_qr_code', QR_CODES.coupleH1).first(),
        db('booking_seats').where('ticket_qr_code', QR_CODES.coupleH2).first(),
      ]);
      expect(h1Row.checked_in_at).not.toBeNull();
      expect(h1Row.checked_in_by).toBe(SEED_IDS.users.staffLangDaiHoc);
      expect(h2Row.checked_in_at).not.toBeNull();
      expect(h2Row.checked_in_by).toBe(SEED_IDS.users.staffLangDaiHoc);
    });

    it('enforces route-level rate limiting with 429 on excessive check-in attempts', async () => {
      const env = parseApiEnv({
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        CORS_ORIGIN: 'http://localhost:5173',
        RATE_LIMIT_MAX: '500',
      });
      const limitedApp = createApp({
        env,
        authConfig,
        logger: createLogger({ level: 'silent' }),
        database: db,
        bookingClock: () => FIXED_NOW,
        bookingPolicy: {
          cancelMinHoursBeforeShowtime: 2,
          createRateLimitWindowMs: 60_000,
          createRateLimitMax: 15,
          lookupRateLimitWindowMs: 60_000,
          lookupRateLimitMax: 20,
          checkInOpenMinutesBeforeShowtime: 30,
          checkInRateLimitWindowMs: 60_000,
          checkInRateLimitMax: 2,
        },
      });

      const r1 = await request(limitedApp)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.coupleH1 });
      const r2 = await request(limitedApp)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.coupleH2 });
      const r3 = await request(limitedApp)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffLangDaiHocToken}`)
        .send({ showtimeId: TEST_IDS.showtimeOpen, ticketQrCode: QR_CODES.coupleH1 });

      expect(r1.status).toBe(409);
      expect(r2.status).toBe(409);
      expect(r3.status).toBe(429);
      expect(r3.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    });
  },
);
