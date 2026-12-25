import { CheckInTicketResponseSchema, type CheckInTicketResponse } from '@ctbs/shared';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadAuthConfig, signAccessToken, type AuthConfig } from '../src/auth/index.js';
import { parseApiEnv, type BookingPolicyConfig } from '../src/config/env.js';
import { AppError } from '../src/lib/errors.js';
import { createLogger } from '../src/lib/logger.js';
import { DEFAULT_BOOKING_POLICY, type BookingsRepository } from '../src/repositories/bookings.js';

const TEST_SECRET = '0123456789abcdef0123456789abcdef-cinema-secret';
const CINEMA_HCM = '11111111-1111-4111-8111-111111111101';
const CINEMA_TAN_PHU = '11111111-1111-4111-8111-111111111102';
const SHOWTIME_ID = '77777777-7777-4777-8777-777777777701';
const MISSING_SHOWTIME_ID = '77777777-7777-4777-8777-777777777799';
const BOOKING_SEAT_ID = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
const STAFF_ID = '33333333-3333-4333-8333-333333333301';
const MANAGER_ID = '33333333-3333-4333-8333-333333333302';
const ADMIN_ID = '33333333-3333-4333-8333-333333333303';
const CUSTOMER_ID = '33333333-3333-4333-8333-333333333304';
const SAMPLE_QR = 'QR-CNM-8X4K2P9Q-E5';

function makeAuthConfig(): AuthConfig {
  return loadAuthConfig({
    NODE_ENV: 'test',
    JWT_SECRET: TEST_SECRET,
    JWT_ISSUER: 'cinema-ticket-booking-system',
    JWT_AUDIENCE: 'cinema-ticket-booking-web',
    CORS_ORIGIN: 'http://localhost:5173',
  });
}

function makeCheckInResponse(
  overrides: Partial<CheckInTicketResponse> = {},
): CheckInTicketResponse {
  return {
    bookingCode: 'CNM-8X4K2P9Q',
    bookingSeatId: BOOKING_SEAT_ID,
    showtimeId: SHOWTIME_ID,
    cinemaId: CINEMA_HCM,
    ticketQrCode: SAMPLE_QR,
    seatCode: 'E5',
    seatType: 'standard',
    customerName: 'Nguyen Van A',
    movieTitle: 'Hanh Trinh Ngan Ha',
    cinemaName: 'AURA Lang Dai Hoc',
    screenName: 'Phong 01',
    startsAt: '2026-12-20T12:30:00.000Z',
    checkedInAt: '2026-12-20T12:05:00.000Z',
    checkedInBy: STAFF_ID,
    checkedInByName: 'Staff Demo',
    ...overrides,
  };
}

function makeStubBookingsRepo(overrides: Partial<BookingsRepository> = {}): BookingsRepository {
  return {
    createPendingBooking: vi.fn(async () => {
      throw new Error('Not implemented in stub');
    }),
    attachPaymentSession: vi.fn(async () => {
      throw new Error('Not implemented in stub');
    }),
    markBookingPaymentInitFailed: vi.fn(async () => undefined),
    listBookings: vi.fn(async () => {
      throw new Error('Not implemented in stub');
    }),
    getBookingByCode: vi.fn(async () => null),
    lookupPublicBooking: vi.fn(async () => null),
    cancelBooking: vi.fn(async () => {
      throw new Error('Not implemented in stub');
    }),
    getShowtimeCinemaId: vi.fn(async (showtimeId) =>
      showtimeId === MISSING_SHOWTIME_ID ? null : CINEMA_HCM,
    ),
    checkInTicket: vi.fn(async (input) =>
      makeCheckInResponse({
        showtimeId: input.showtimeId,
        ticketQrCode: input.ticketQrCode,
        checkedInBy: input.actorUserId,
      }),
    ),
    processPaymentWebhook: vi.fn(async () => {
      throw new Error('Not implemented in stub');
    }),
    ...overrides,
  };
}

function makeTestApp(options: {
  repo?: BookingsRepository;
  bookingPolicy?: Partial<BookingPolicyConfig>;
}) {
  const authConfig = makeAuthConfig();
  const env = parseApiEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    CORS_ORIGIN: 'http://localhost:5173',
    RATE_LIMIT_MAX: '200',
  });
  const bookingsRepo = options.repo ?? makeStubBookingsRepo();
  const app = createApp({
    env,
    authConfig,
    logger: createLogger({ level: 'silent' }),
    bookingsRepo,
    bookingPolicy: {
      ...DEFAULT_BOOKING_POLICY,
      ...options.bookingPolicy,
    },
  });
  return { app, authConfig, bookingsRepo };
}

describe('POST /api/v1/tickets/check-in routes (stubbed repository)', () => {
  it('returns 401 when unauthenticated', async () => {
    const { app } = makeTestApp({});
    const res = await request(app).post('/api/v1/tickets/check-in').send({
      showtimeId: SHOWTIME_ID,
      ticketQrCode: SAMPLE_QR,
    });

    expect(res.status).toBe(401);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('returns 403 for customer role', async () => {
    const { app, authConfig, bookingsRepo } = makeTestApp({});
    const token = (
      await signAccessToken({ userId: CUSTOMER_ID, role: 'customer', cinemaId: null }, authConfig)
    ).token;

    const res = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${token}`)
      .send({ showtimeId: SHOWTIME_ID, ticketQrCode: SAMPLE_QR });

    expect(res.status).toBe(403);
    expect(bookingsRepo.checkInTicket).not.toHaveBeenCalled();
  });

  it('returns 400 on missing or invalid showtimeId and short or blank ticketQrCode', async () => {
    const { app, authConfig } = makeTestApp({});
    const token = (
      await signAccessToken({ userId: STAFF_ID, role: 'staff', cinemaId: CINEMA_HCM }, authConfig)
    ).token;

    const missingShowtime = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${token}`)
      .send({ ticketQrCode: SAMPLE_QR });
    expect(missingShowtime.status).toBe(400);

    const badShowtime = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${token}`)
      .send({ showtimeId: 'not-a-uuid', ticketQrCode: SAMPLE_QR });
    expect(badShowtime.status).toBe(400);

    const shortQr = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${token}`)
      .send({ showtimeId: SHOWTIME_ID, ticketQrCode: 'short' });
    expect(shortQr.status).toBe(400);

    const blankQr = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${token}`)
      .send({ showtimeId: SHOWTIME_ID, ticketQrCode: '          ' });
    expect(blankQr.status).toBe(400);
  });

  it('returns 403 when staff or manager targets a showtime in another cinema', async () => {
    const { app, authConfig, bookingsRepo } = makeTestApp({});
    const otherStaffToken = (
      await signAccessToken(
        { userId: STAFF_ID, role: 'staff', cinemaId: CINEMA_TAN_PHU },
        authConfig,
      )
    ).token;
    const otherManagerToken = (
      await signAccessToken(
        { userId: MANAGER_ID, role: 'manager', cinemaId: CINEMA_TAN_PHU },
        authConfig,
      )
    ).token;

    const staffRes = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${otherStaffToken}`)
      .send({ showtimeId: SHOWTIME_ID, ticketQrCode: SAMPLE_QR });
    expect(staffRes.status).toBe(403);
    expect(staffRes.body.error.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');

    const managerRes = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${otherManagerToken}`)
      .send({ showtimeId: SHOWTIME_ID, ticketQrCode: SAMPLE_QR });
    expect(managerRes.status).toBe(403);
    expect(managerRes.body.error.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');
    expect(bookingsRepo.checkInTicket).not.toHaveBeenCalled();
  });

  it('returns 404 when showtime or ticket QR code is not found', async () => {
    const repo = makeStubBookingsRepo({
      checkInTicket: vi.fn(async () => {
        throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket QR code not found');
      }),
    });
    const { app, authConfig } = makeTestApp({ repo });
    const staffToken = (
      await signAccessToken({ userId: STAFF_ID, role: 'staff', cinemaId: CINEMA_HCM }, authConfig)
    ).token;

    const missingShowtimeRes = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ showtimeId: MISSING_SHOWTIME_ID, ticketQrCode: SAMPLE_QR });
    expect(missingShowtimeRes.status).toBe(404);
    expect(missingShowtimeRes.body.error.code).toBe('SHOWTIME_NOT_FOUND');

    const missingTicketRes = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ showtimeId: SHOWTIME_ID, ticketQrCode: 'QR-CNM-MISSING01' });
    expect(missingTicketRes.status).toBe(404);
    expect(missingTicketRes.body.error.code).toBe('TICKET_NOT_FOUND');
  });

  it('returns 200 with no-store and CheckInTicketResponseSchema payload for staff, manager, and admin', async () => {
    const { app, authConfig, bookingsRepo } = makeTestApp({});
    const staffToken = (
      await signAccessToken({ userId: STAFF_ID, role: 'staff', cinemaId: CINEMA_HCM }, authConfig)
    ).token;
    const managerToken = (
      await signAccessToken(
        { userId: MANAGER_ID, role: 'manager', cinemaId: CINEMA_HCM },
        authConfig,
      )
    ).token;
    const adminToken = (
      await signAccessToken({ userId: ADMIN_ID, role: 'admin', cinemaId: null }, authConfig)
    ).token;

    const staffRes = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ showtimeId: SHOWTIME_ID, ticketQrCode: `  ${SAMPLE_QR}  ` });
    expect(staffRes.status).toBe(200);
    expect(staffRes.headers['cache-control']).toBe('no-store');
    expect(CheckInTicketResponseSchema.safeParse(staffRes.body).success).toBe(true);
    expect(bookingsRepo.checkInTicket).toHaveBeenCalledWith({
      showtimeId: SHOWTIME_ID,
      ticketQrCode: SAMPLE_QR,
      actorUserId: STAFF_ID,
      actorRole: 'staff',
      scopedCinemaId: CINEMA_HCM,
    });

    const managerRes = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ showtimeId: SHOWTIME_ID, ticketQrCode: SAMPLE_QR });
    expect(managerRes.status).toBe(200);

    const adminRes = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ showtimeId: SHOWTIME_ID, ticketQrCode: SAMPLE_QR });
    expect(adminRes.status).toBe(200);
    expect(bookingsRepo.checkInTicket).toHaveBeenLastCalledWith({
      showtimeId: SHOWTIME_ID,
      ticketQrCode: SAMPLE_QR,
      actorUserId: ADMIN_ID,
      actorRole: 'admin',
      scopedCinemaId: null,
    });
  });

  it('propagates 409 conflict and 422 showtime mismatch errors from repository', async () => {
    const cases = [
      {
        status: 409,
        code: 'TICKET_ALREADY_CHECKED_IN',
        message: 'Ticket has already been checked in',
      },
      { status: 409, code: 'TICKET_CANCELLED', message: 'Ticket has been cancelled' },
      {
        status: 409,
        code: 'BOOKING_NOT_CONFIRMED',
        message: 'Booking payment has not been confirmed',
      },
      {
        status: 409,
        code: 'CHECK_IN_WINDOW_NOT_OPEN',
        message: 'Check-in opens 30 minutes before showtime',
      },
      {
        status: 422,
        code: 'TICKET_SHOWTIME_MISMATCH',
        message: 'Ticket does not belong to the selected showtime',
      },
    ];

    for (const item of cases) {
      const repo = makeStubBookingsRepo({
        checkInTicket: vi.fn(async () => {
          throw new AppError(item.status, item.code, item.message);
        }),
      });
      const { app, authConfig } = makeTestApp({ repo });
      const token = (
        await signAccessToken({ userId: STAFF_ID, role: 'staff', cinemaId: CINEMA_HCM }, authConfig)
      ).token;

      const res = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${token}`)
        .send({ showtimeId: SHOWTIME_ID, ticketQrCode: SAMPLE_QR });

      expect(res.status).toBe(item.status);
      expect(res.body.error.code).toBe(item.code);
      expect(res.headers['cache-control']).toBe('no-store');
    }
  });

  it('enforces route-level rate limiting and returns 429 RATE_LIMIT_EXCEEDED', async () => {
    const { app, authConfig } = makeTestApp({
      bookingPolicy: {
        checkInRateLimitWindowMs: 60_000,
        checkInRateLimitMax: 2,
      },
    });
    const token = (
      await signAccessToken({ userId: STAFF_ID, role: 'staff', cinemaId: CINEMA_HCM }, authConfig)
    ).token;

    const r1 = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${token}`)
      .send({ showtimeId: SHOWTIME_ID, ticketQrCode: SAMPLE_QR });
    const r2 = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${token}`)
      .send({ showtimeId: SHOWTIME_ID, ticketQrCode: SAMPLE_QR });
    const r3 = await request(app)
      .post('/api/v1/tickets/check-in')
      .set('Authorization', `Bearer ${token}`)
      .send({ showtimeId: SHOWTIME_ID, ticketQrCode: SAMPLE_QR });

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(r3.headers['cache-control']).toBe('no-store');
  });
});
