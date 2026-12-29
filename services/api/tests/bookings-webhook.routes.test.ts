import { Writable } from 'node:stream';
import type { Booking, PaginatedBookingsResponse, PublicBookingLookupResponse } from '@ctbs/shared';
import knex from 'knex';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadAuthConfig, signAccessToken, type AuthConfig } from '../src/auth/index.js';
import { parseApiEnv } from '../src/config/env.js';
import {
  deriveGuestManageSigningKey,
  hashGuestManageToken,
  issueSignedGuestManageToken,
} from '../src/lib/booking-helpers.js';
import { AppError } from '../src/lib/errors.js';
import { createLogger } from '../src/lib/logger.js';
import type { NotificationClient } from '../src/lib/notification-client.js';
import type { PaymentClient } from '../src/lib/payment-client.js';
import { signPaymentWebhook, type PaymentWebhookConfig } from '../src/lib/payment-webhook.js';
import {
  createKnexBookingsRepository,
  type BookingsRepository,
} from '../src/repositories/bookings.js';

const TEST_SECRET = '0123456789abcdef0123456789abcdef-cinema-secret';
const WEBHOOK_SECRET = 'fedcba9876543210fedcba9876543210';
const CINEMA_HCM = '11111111-1111-4111-8111-111111111101';
const CINEMA_HN = '11111111-1111-4111-8111-111111111102';
const SHOWTIME_ID = '77777777-7777-4777-8777-777777777701';
const HOLD_TOKEN = '99999999-9999-4999-8999-999999999901';
const BOOKING_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const PAYMENT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const EVENT_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
const SEAT_1 = '88888888-8888-4888-8888-888888888801';
const CUSTOMER_ID = '33333333-3333-4333-8333-333333333301';

function makeAuthConfig(): AuthConfig {
  return loadAuthConfig({
    NODE_ENV: 'test',
    JWT_SECRET: TEST_SECRET,
    JWT_ISSUER: 'cinema-ticket-booking-system',
    JWT_AUDIENCE: 'cinema-ticket-booking-web',
    CORS_ORIGIN: 'http://localhost:5173',
  });
}

const MOVIE_ID = '55555555-5555-4555-8555-555555555501';
const SCREEN_ID = '22222222-2222-4222-8222-222222222201';
const SHOWTIME_2_ID = '77777777-7777-4777-8777-777777777702';
const BOOKING_2_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';

const SAMPLE_SHOWTIME_META_ROW = {
  id: SHOWTIME_ID,
  movie_id: MOVIE_ID,
  cinema_id: CINEMA_HCM,
  screen_id: SCREEN_ID,
  format: '2D' as const,
  starts_at: '2026-12-20T12:30:00.000Z',
  ends_at: '2026-12-20T14:45:00.000Z',
  status: 'on_sale' as const,
  movie_title: 'Galaxy Odyssey',
  cinema_name: 'Aura Dong Khoi',
  screen_name: 'Phong 01',
};

const SAMPLE_SHOWTIME_SUMMARY = {
  id: SHOWTIME_ID,
  movieId: MOVIE_ID,
  movieTitle: 'Galaxy Odyssey',
  cinemaId: CINEMA_HCM,
  cinemaName: 'Aura Dong Khoi',
  screenId: SCREEN_ID,
  screenName: 'Phong 01',
  format: '2D' as const,
  startsAt: '2026-12-20T12:30:00.000Z',
  endsAt: '2026-12-20T14:45:00.000Z',
};

function makeSampleBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: BOOKING_ID,
    bookingCode: 'CNM-8X4K2P9Q',
    showtimeId: SHOWTIME_ID,
    cinemaId: CINEMA_HCM,
    showtime: SAMPLE_SHOWTIME_SUMMARY,
    userId: CUSTOMER_ID,
    customerName: 'Nguyen Van A',
    customerEmail: 'customer@example.com',
    customerPhone: '0901234567',
    status: 'pending_payment',
    seatsTotalVnd: 75000,
    concessionsTotalVnd: 0,
    totalAmountVnd: 75000,
    paymentTransactionId: PAYMENT_ID,
    paymentExpiresAt: '2026-12-20T10:15:00.000Z',
    confirmedAt: null,
    cancelledAt: null,
    cancellationReason: null,
    seats: [
      {
        id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
        seatId: SEAT_1,
        seatCode: 'A1',
        seatType: 'standard',
        unitPriceVnd: 75000,
        status: 'pending_payment',
        ticketQrCode: null,
        checkedInAt: null,
      },
    ],
    concessions: [],
    createdAt: '2026-12-20T02:01:00.000Z',
    updatedAt: '2026-12-20T02:01:00.000Z',
    ...overrides,
  };
}

function makeStubRepo(overrides: Partial<BookingsRepository> = {}): BookingsRepository {
  const sampleBooking = makeSampleBooking();
  const paginated: PaginatedBookingsResponse = {
    data: [sampleBooking],
    pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
  };
  const lookupSummary: PublicBookingLookupResponse = {
    bookingCode: sampleBooking.bookingCode,
    showtimeId: sampleBooking.showtimeId,
    cinemaId: sampleBooking.cinemaId,
    showtime: SAMPLE_SHOWTIME_SUMMARY,
    status: 'confirmed',
    maskedCustomerName: 'N***** V** *',
    maskedCustomerEmail: 'cu***@example.com',
    maskedCustomerPhone: '090***4567',
    seatsTotalVnd: 75000,
    concessionsTotalVnd: 0,
    totalAmountVnd: 75000,
    confirmedAt: '2026-12-20T10:01:00.000Z',
    canManage: false,
    seats: sampleBooking.seats.map((seat) => ({ ...seat, ticketQrCode: null })),
    concessions: [],
  };

  return {
    createPendingBooking: vi.fn(async (input) => ({
      booking: makeSampleBooking({
        userId: input.userId ?? null,
        paymentTransactionId: null,
      }),
      guestManageToken: input.userId ? null : 'gst_0123456789abcdef0123456789abcdef',
    })),
    attachPaymentSession: vi.fn(async () => sampleBooking),
    markBookingPaymentInitFailed: vi.fn(async () => undefined),
    listBookings: vi.fn(async () => paginated),
    getBookingByCode: vi.fn(async () => sampleBooking),
    lookupPublicBooking: vi.fn(async () => lookupSummary),
    cancelBooking: vi.fn(async () => ({
      booking: makeSampleBooking({
        status: 'cancelled',
        cancelledAt: '2026-12-20T10:02:00.000Z',
        cancellationReason: 'Schedule conflict',
      }),
      previousStatus: 'confirmed' as const,
      notificationContext: {
        bookingCode: sampleBooking.bookingCode,
        customerName: sampleBooking.customerName,
        customerEmail: sampleBooking.customerEmail,
        movieTitle: 'Galaxy Odyssey',
        cinemaName: 'Aura Dong Khoi',
        screenName: 'Phong 01',
        startsAt: '2026-12-20T19:30:00.000Z',
        totalAmountVnd: 75000,
        seats: [{ seatCode: 'A1', seatType: 'standard', unitPriceVnd: 75000, ticketQrCode: null }],
        cancellationReason: 'Schedule conflict',
      },
    })),
    getShowtimeCinemaId: vi.fn(async () => CINEMA_HCM),
    checkInTicket: vi.fn(async (input) => ({
      bookingCode: sampleBooking.bookingCode,
      bookingSeatId: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
      showtimeId: input.showtimeId,
      cinemaId: CINEMA_HCM,
      ticketQrCode: input.ticketQrCode,
      seatCode: 'A1',
      seatType: 'standard' as const,
      customerName: sampleBooking.customerName,
      movieTitle: 'Galaxy Odyssey',
      cinemaName: 'Aura Dong Khoi',
      screenName: 'Phong 01',
      startsAt: '2026-12-20T19:30:00.000Z',
      checkedInAt: '2026-12-20T19:05:00.000Z',
      checkedInBy: input.actorUserId,
      checkedInByName: 'Staff Demo',
    })),
    processPaymentWebhook: vi.fn(async () => ({
      status: 'processed' as const,
      eventId: EVENT_ID,
      transition: 'confirmed' as const,
      booking: makeSampleBooking({ status: 'confirmed' }),
      notificationContext: {
        bookingCode: sampleBooking.bookingCode,
        customerName: sampleBooking.customerName,
        customerEmail: sampleBooking.customerEmail,
        movieTitle: 'Galaxy Odyssey',
        cinemaName: 'Aura Dong Khoi',
        screenName: 'Phong 01',
        startsAt: '2026-12-20T19:30:00.000Z',
        totalAmountVnd: 75000,
        seats: [
          {
            seatCode: 'A1',
            seatType: 'standard',
            unitPriceVnd: 75000,
            ticketQrCode: 'TKT-00112233445566778899AABBCCDDEEFF',
          },
        ],
        cancellationReason: null,
        guestManageToken: 'gst_v1.samplePayload.sampleSignature',
        guestManageExpiresAt: '2026-12-21T19:30:00.000Z',
      },
    })),
    ...overrides,
  };
}

function makeStubPaymentClient(overrides: Partial<PaymentClient> = {}): PaymentClient {
  return {
    createSession: vi.fn(async () => ({
      paymentId: PAYMENT_ID,
      status: 'PENDING',
      expiresAt: '2026-12-20T10:15:00.000Z',
      checkoutToken: 'chk_0123456789abcdef0123456789abcdef',
      paymentUrl: `http://localhost:3001/payments/sessions/${PAYMENT_ID}/checkout`,
    })),
    ...overrides,
  };
}

function makeStubNotificationClient(
  overrides: Partial<NotificationClient> = {},
): NotificationClient {
  return {
    sendNotification: vi.fn(async () => ({
      notificationId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
      status: 'sent' as const,
    })),
    ...overrides,
  };
}

function buildTestApp(
  options: {
    repo?: BookingsRepository;
    paymentClient?: PaymentClient;
    notificationClient?: NotificationClient;
    webhookConfig?: PaymentWebhookConfig;
    createRateLimitMax?: number;
    lookupRateLimitMax?: number;
    logDestination?: Writable;
  } = {},
) {
  const env = parseApiEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: options.logDestination ? 'info' : 'silent',
    CORS_ORIGIN: 'http://localhost:5173',
    RATE_LIMIT_MAX: '500',
  });
  return createApp({
    env,
    authConfig: makeAuthConfig(),
    logger: createLogger({
      level: options.logDestination ? 'info' : 'silent',
      ...(options.logDestination ? { destination: options.logDestination } : {}),
    }),
    bookingsRepo: options.repo ?? makeStubRepo(),
    bookingPolicy: {
      cancelMinHoursBeforeShowtime: 2,
      createRateLimitWindowMs: 60_000,
      createRateLimitMax: options.createRateLimitMax ?? 50,
      lookupRateLimitWindowMs: 60_000,
      lookupRateLimitMax: options.lookupRateLimitMax ?? 50,
    },
    paymentClient: options.paymentClient ?? makeStubPaymentClient(),
    notificationClient: options.notificationClient ?? makeStubNotificationClient(),
    paymentWebhookConfig: options.webhookConfig ?? {
      secret: WEBHOOK_SECRET,
      maxAgeSeconds: 300,
    },
  });
}

describe('Bookings & Payment Webhook Routes (Supertest)', () => {
  describe('POST /api/v1/bookings', () => {
    it('creates a guest booking, calls Payment Service, and returns paymentUrl, checkoutToken, and guestManageToken', async () => {
      const repo = makeStubRepo();
      const paymentClient = makeStubPaymentClient();
      const app = buildTestApp({ repo, paymentClient });

      const res = await request(app).post('/api/v1/bookings').set('X-Request-Id', 'req-bk-1').send({
        showtimeId: SHOWTIME_ID,
        holdToken: HOLD_TOKEN,
        customerName: 'Guest User',
        customerEmail: 'guest@example.com',
        customerPhone: '0901234567',
      });

      expect(res.status).toBe(201);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.paymentUrl).toContain(PAYMENT_ID);
      expect(res.body.paymentCheckoutToken).toBe('chk_0123456789abcdef0123456789abcdef');
      expect(res.body.guestManageToken).toBe('gst_0123456789abcdef0123456789abcdef');
      expect(paymentClient.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingId: BOOKING_ID,
          bookingCode: 'CNM-8X4K2P9Q',
          amountVnd: 75000,
          idempotencyKey: `booking-${BOOKING_ID}`,
          expiresAt: '2026-12-20T10:15:00.000Z',
          requestId: 'req-bk-1',
        }),
      );
    });

    it('forwards paymentProvider to paymentClient.createSession', async () => {
      const repo = makeStubRepo();
      const paymentClient = makeStubPaymentClient();
      const app = buildTestApp({ repo, paymentClient });

      const res = await request(app).post('/api/v1/bookings').send({
        showtimeId: SHOWTIME_ID,
        holdToken: HOLD_TOKEN,
        customerName: 'Guest User',
        customerEmail: 'guest@example.com',
        customerPhone: '0901234567',
        paymentProvider: 'mock_card',
      });

      expect(res.status).toBe(201);
      expect(paymentClient.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentProvider: 'mock_card',
        }),
      );
    });

    it('creates a customer booking when authenticated and sets guestManageToken to null', async () => {
      const authConfig = makeAuthConfig();
      const { token } = await signAccessToken(
        { userId: CUSTOMER_ID, role: 'customer', cinemaId: null },
        authConfig,
      );
      const repo = makeStubRepo();
      const app = buildTestApp({ repo });

      const res = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${token}`)
        .send({
          showtimeId: SHOWTIME_ID,
          holdToken: HOLD_TOKEN,
          customerName: 'Customer A',
          customerEmail: 'customer@example.com',
          customerPhone: '0901234567',
        });

      expect(res.status).toBe(201);
      expect(res.body.guestManageToken).toBeNull();
      expect(repo.createPendingBooking).toHaveBeenCalledWith(
        expect.objectContaining({ userId: CUSTOMER_ID }),
      );
    });

    it('marks pending booking cancelled if Payment Service times out (504)', async () => {
      const repo = makeStubRepo();
      const paymentClient = makeStubPaymentClient({
        createSession: vi.fn(async () => {
          throw new AppError(504, 'PAYMENT_SERVICE_TIMEOUT', 'Payment service timed out');
        }),
      });
      const app = buildTestApp({ repo, paymentClient });

      const res = await request(app).post('/api/v1/bookings').send({
        showtimeId: SHOWTIME_ID,
        holdToken: HOLD_TOKEN,
        customerName: 'Guest User',
        customerEmail: 'guest@example.com',
        customerPhone: '0901234567',
      });

      expect(res.status).toBe(504);
      expect(res.body.error.code).toBe('PAYMENT_SERVICE_TIMEOUT');
      expect(repo.markBookingPaymentInitFailed).toHaveBeenCalledWith(
        BOOKING_ID,
        'Payment session initialization failed',
      );
    });

    it('returns 400 for invalid payload and 429 when booking rate limit is exceeded', async () => {
      const app = buildTestApp({ createRateLimitMax: 1 });

      const badRes = await request(app).post('/api/v1/bookings').send({
        showtimeId: 'not-a-uuid',
      });
      expect(badRes.status).toBe(400);

      const limitedRes = await request(app).post('/api/v1/bookings').send({
        showtimeId: SHOWTIME_ID,
        holdToken: HOLD_TOKEN,
        customerName: 'Guest User',
        customerEmail: 'guest@example.com',
        customerPhone: '0901234567',
      });
      expect(limitedRes.status).toBe(429);
      expect(limitedRes.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    });
  });

  describe('GET /api/v1/bookings & GET /api/v1/bookings/:bookingCode', () => {
    it('enforces authentication and cinema scope on GET /api/v1/bookings', async () => {
      const authConfig = makeAuthConfig();
      const { token: managerHcmToken } = await signAccessToken(
        { userId: CUSTOMER_ID, role: 'manager', cinemaId: CINEMA_HCM },
        authConfig,
      );
      const repo = makeStubRepo();
      const app = buildTestApp({ repo });

      const unauthRes = await request(app).get('/api/v1/bookings');
      expect(unauthRes.status).toBe(401);

      const crossCinemaRes = await request(app)
        .get(`/api/v1/bookings?cinemaId=${CINEMA_HN}`)
        .set('Authorization', `Bearer ${managerHcmToken}`);
      expect(crossCinemaRes.status).toBe(403);

      const okRes = await request(app)
        .get('/api/v1/bookings')
        .set('Authorization', `Bearer ${managerHcmToken}`);
      expect(okRes.status).toBe(200);
      expect(okRes.headers['cache-control']).toBe('no-store');
      expect(okRes.body.data[0].showtime).toEqual(SAMPLE_SHOWTIME_SUMMARY);
      expect(okRes.body.data[0].showtime.startsAt).not.toBe(okRes.body.data[0].createdAt);
      expect(repo.listBookings).toHaveBeenCalledWith(
        expect.objectContaining({ actorRole: 'manager', scopedCinemaId: CINEMA_HCM }),
      );
    });

    it('returns 404 anti-IDOR when GET /api/v1/bookings/:bookingCode does not belong to caller', async () => {
      const authConfig = makeAuthConfig();
      const { token: customerToken } = await signAccessToken(
        { userId: CUSTOMER_ID, role: 'customer', cinemaId: null },
        authConfig,
      );
      const repo = makeStubRepo({
        getBookingByCode: vi.fn(async () => null),
      });
      const app = buildTestApp({ repo });

      const res = await request(app)
        .get('/api/v1/bookings/CNM-OTHER999')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('BOOKING_NOT_FOUND');
    });

    it('restricts staff GET /api/v1/bookings and GET /api/v1/bookings/:bookingCode to own bookings only', async () => {
      const authConfig = makeAuthConfig();
      const staffUserId = '44444444-4444-4444-8444-444444444401';
      const { token: staffToken } = await signAccessToken(
        { userId: staffUserId, role: 'staff', cinemaId: CINEMA_HCM },
        authConfig,
      );
      const staffOwnBooking = makeSampleBooking({
        bookingCode: 'CNM-STAFF001',
        userId: staffUserId,
      });
      const repo = makeStubRepo({
        listBookings: vi.fn(async (input) =>
          input.actorRole === 'staff' &&
          input.actorUserId === staffUserId &&
          input.scopedCinemaId === null
            ? {
                data: [staffOwnBooking],
                pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
              }
            : paginated,
        ),
        getBookingByCode: vi.fn(async (code, access) => {
          if (code === staffOwnBooking.bookingCode && access.userId === staffUserId) {
            return staffOwnBooking;
          }
          return null;
        }),
      });
      const app = buildTestApp({ repo });

      const listRes = await request(app)
        .get(`/api/v1/bookings?cinemaId=${CINEMA_HCM}`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toHaveLength(1);
      expect(listRes.body.data[0].bookingCode).toBe('CNM-STAFF001');
      expect(repo.listBookings).toHaveBeenCalledWith(
        expect.objectContaining({
          actorRole: 'staff',
          actorUserId: staffUserId,
          scopedCinemaId: null,
        }),
      );

      const otherRes = await request(app)
        .get('/api/v1/bookings/CNM-8X4K2P9Q')
        .set('Authorization', `Bearer ${staffToken}`);
      expect(otherRes.status).toBe(404);
      expect(otherRes.body.error.code).toBe('BOOKING_NOT_FOUND');

      const ownRes = await request(app)
        .get('/api/v1/bookings/CNM-STAFF001')
        .set('Authorization', `Bearer ${staffToken}`);
      expect(ownRes.status).toBe(200);
      expect(ownRes.body.bookingCode).toBe('CNM-STAFF001');
    });
  });

  describe('POST /api/v1/bookings/lookup & POST /api/v1/bookings/:bookingCode/cancel', () => {
    it('returns masked PII with canManage: false and null QR on public lookup, and enforces rate limit 429', async () => {
      const app = buildTestApp({ lookupRateLimitMax: 1 });

      const okRes = await request(app)
        .post('/api/v1/bookings/lookup')
        .send({ bookingCode: 'CNM-8X4K2P9Q' });

      expect(okRes.status).toBe(200);
      expect(okRes.headers['cache-control']).toBe('no-store');
      expect(okRes.body.showtime).toEqual(SAMPLE_SHOWTIME_SUMMARY);
      expect(okRes.body.maskedCustomerEmail).toBe('cu***@example.com');
      expect(okRes.body.canManage).toBe(false);
      expect(okRes.body.seats[0].ticketQrCode).toBeNull();

      const limitedRes = await request(app)
        .post('/api/v1/bookings/lookup')
        .send({ bookingCode: 'CNM-8X4K2P9Q' });
      expect(limitedRes.status).toBe(429);
    });

    it('cancels a booking and dispatches booking_cancelled notification without failing on notification error', async () => {
      const notificationClient = makeStubNotificationClient({
        sendNotification: vi.fn(async () => {
          throw new Error('SMTP offline');
        }),
      });
      const app = buildTestApp({ notificationClient });

      const res = await request(app)
        .post('/api/v1/bookings/CNM-8X4K2P9Q/cancel')
        .set('X-Request-Id', 'req-cancel-1')
        .send({
          guestManageToken: 'gst_0123456789abcdef0123456789abcdef',
          reason: 'Schedule conflict',
        });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('cancelled');
      expect(notificationClient.sendNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'booking_cancelled',
          bookingCode: 'CNM-8X4K2P9Q',
        }),
        { requestId: 'req-cancel-1' },
      );
    });

    it('propagates 409 cancellation policy violation', async () => {
      const repo = makeStubRepo({
        cancelBooking: vi.fn(async () => {
          throw new AppError(409, 'CANCELLATION_CUTOFF_PASSED', 'Cutoff passed');
        }),
      });
      const app = buildTestApp({ repo });

      const res = await request(app).post('/api/v1/bookings/CNM-8X4K2P9Q/cancel').send({
        guestManageToken: 'gst_0123456789abcdef0123456789abcdef',
      });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CANCELLATION_CUTOFF_PASSED');
    });
  });

  describe('POST /api/v1/internal/webhooks/payment', () => {
    function buildSignedWebhookPayload(
      overrides: Record<string, unknown> = {},
      timestampOffsetSeconds = 0,
    ) {
      const timestamp = Math.floor(Date.now() / 1000) + timestampOffsetSeconds;
      const bodyObj = {
        eventId: EVENT_ID,
        eventType: 'payment.succeeded',
        transactionId: PAYMENT_ID,
        bookingId: BOOKING_ID,
        bookingCode: 'CNM-8X4K2P9Q',
        amountVnd: 75000,
        currency: 'VND',
        provider: 'mock_gateway',
        status: 'succeeded',
        occurredAt: '2026-12-20T10:01:00.000Z',
        failureReason: null,
        ...overrides,
      };
      const rawBody = Buffer.from(JSON.stringify(bodyObj), 'utf8');
      const signature = signPaymentWebhook(
        { timestamp, eventId: EVENT_ID, rawBody },
        WEBHOOK_SECRET,
      );
      return { timestamp, rawBody, signature };
    }

    it('accepts valid HMAC webhook, dispatches opaque QR and guest manage link for guest bookings, and avoids logging raw tokens', async () => {
      const chunks: string[] = [];
      const logDestination = new Writable({
        write(chunk, _encoding, callback) {
          chunks.push(String(chunk));
          callback();
        },
      });
      const repo = makeStubRepo();
      const notificationClient = makeStubNotificationClient();
      const app = buildTestApp({ repo, notificationClient, logDestination });
      const { timestamp, rawBody, signature } = buildSignedWebhookPayload();

      const res = await request(app)
        .post('/api/v1/internal/webhooks/payment')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Timestamp', String(timestamp))
        .set('X-Webhook-Event-Id', EVENT_ID)
        .set('X-Webhook-Signature', signature)
        .set('X-Request-Id', 'req-wh-1')
        .send(rawBody.toString('utf8'));

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        received: true,
        eventId: EVENT_ID,
        status: 'processed',
      });
      expect(notificationClient.sendNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'booking_ticket',
          bookingCode: 'CNM-8X4K2P9Q',
          payload: expect.objectContaining({
            ticketQrCodes: ['TKT-00112233445566778899AABBCCDDEEFF'],
            guestManageToken: 'gst_v1.samplePayload.sampleSignature',
            guestManageUrl:
              'http://localhost:5173/tickets/lookup?code=CNM-8X4K2P9Q&token=gst_v1.samplePayload.sampleSignature',
            guestManageExpiresAt: '2026-12-21T19:30:00.000Z',
          }),
        }),
        { requestId: 'req-wh-1' },
      );

      const logOutput = chunks.join('');
      expect(logOutput).not.toContain('gst_v1.samplePayload.sampleSignature');
    });

    it('omits guestManageToken, guestManageUrl, and guestManageExpiresAt for member booking confirmation emails', async () => {
      const repo = makeStubRepo({
        processPaymentWebhook: vi.fn(async () => ({
          status: 'processed' as const,
          eventId: EVENT_ID,
          transition: 'confirmed' as const,
          booking: makeSampleBooking({ status: 'confirmed', userId: CUSTOMER_ID }),
          notificationContext: {
            bookingCode: 'CNM-8X4K2P9Q',
            customerName: 'Nguyen Van A',
            customerEmail: 'customer@example.com',
            movieTitle: 'Galaxy Odyssey',
            cinemaName: 'Aura Dong Khoi',
            screenName: 'Phong 01',
            startsAt: '2026-12-20T19:30:00.000Z',
            totalAmountVnd: 75000,
            seats: [
              {
                seatCode: 'A1',
                seatType: 'standard',
                unitPriceVnd: 75000,
                ticketQrCode: 'TKT-00112233445566778899AABBCCDDEEFF',
              },
            ],
            cancellationReason: null,
            guestManageToken: null,
            guestManageExpiresAt: null,
          },
        })),
      });
      const sendNotification = vi.fn(async () => ({
        notificationId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
        status: 'sent' as const,
      }));
      const app = buildTestApp({ repo, notificationClient: { sendNotification } });
      const { timestamp, rawBody, signature } = buildSignedWebhookPayload();

      const res = await request(app)
        .post('/api/v1/internal/webhooks/payment')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Timestamp', String(timestamp))
        .set('X-Webhook-Event-Id', EVENT_ID)
        .set('X-Webhook-Signature', signature)
        .send(rawBody.toString('utf8'));

      expect(res.status).toBe(200);
      const sentArg = sendNotification.mock.calls[0]?.[0];
      expect(sentArg?.payload).not.toHaveProperty('guestManageToken');
      expect(sentArg?.payload).not.toHaveProperty('guestManageUrl');
      expect(sentArg?.payload).not.toHaveProperty('guestManageExpiresAt');
    });

    it('acknowledges duplicate webhook events without sending duplicate notification', async () => {
      const repo = makeStubRepo({
        processPaymentWebhook: vi.fn(async () => ({
          status: 'duplicate' as const,
          eventId: EVENT_ID,
        })),
      });
      const notificationClient = makeStubNotificationClient();
      const app = buildTestApp({ repo, notificationClient });
      const { timestamp, rawBody, signature } = buildSignedWebhookPayload();

      const res = await request(app)
        .post('/api/v1/internal/webhooks/payment')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Timestamp', String(timestamp))
        .set('X-Webhook-Event-Id', EVENT_ID)
        .set('X-Webhook-Signature', signature)
        .send(rawBody.toString('utf8'));

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        received: true,
        eventId: EVENT_ID,
        status: 'duplicate',
      });
      expect(notificationClient.sendNotification).not.toHaveBeenCalled();
    });

    it('rejects invalid HMAC signatures and expired timestamps with 401', async () => {
      const app = buildTestApp();
      const valid = buildSignedWebhookPayload();

      const badSigRes = await request(app)
        .post('/api/v1/internal/webhooks/payment')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Timestamp', String(valid.timestamp))
        .set('X-Webhook-Event-Id', EVENT_ID)
        .set('X-Webhook-Signature', 'a'.repeat(64))
        .send(valid.rawBody.toString('utf8'));
      expect(badSigRes.status).toBe(401);
      expect(badSigRes.body.error.code).toBe('INVALID_WEBHOOK_SIGNATURE');

      const expired = buildSignedWebhookPayload({}, -360);
      const expiredRes = await request(app)
        .post('/api/v1/internal/webhooks/payment')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Timestamp', String(expired.timestamp))
        .set('X-Webhook-Event-Id', EVENT_ID)
        .set('X-Webhook-Signature', expired.signature)
        .send(expired.rawBody.toString('utf8'));
      expect(expiredRes.status).toBe(401);
      expect(expiredRes.body.error.code).toBe('EXPIRED_WEBHOOK_TIMESTAMP');
    });

    it('rejects eventId header/payload mismatch with 401 and returns 404 when booking is missing', async () => {
      const repo = makeStubRepo({
        processPaymentWebhook: vi.fn(async () => {
          throw new AppError(404, 'BOOKING_NOT_FOUND', 'Referenced booking not found');
        }),
      });
      const app = buildTestApp({ repo });

      const mismatch = buildSignedWebhookPayload({
        eventId: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc9',
      });
      const mismatchRes = await request(app)
        .post('/api/v1/internal/webhooks/payment')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Timestamp', String(mismatch.timestamp))
        .set('X-Webhook-Event-Id', EVENT_ID)
        .set('X-Webhook-Signature', mismatch.signature)
        .send(mismatch.rawBody.toString('utf8'));
      expect(mismatchRes.status).toBe(401);
      expect(mismatchRes.body.error.code).toBe('WEBHOOK_EVENT_ID_MISMATCH');

      const missing = buildSignedWebhookPayload();
      const missingRes = await request(app)
        .post('/api/v1/internal/webhooks/payment')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Timestamp', String(missing.timestamp))
        .set('X-Webhook-Event-Id', EVENT_ID)
        .set('X-Webhook-Signature', missing.signature)
        .send(missing.rawBody.toString('utf8'));
      expect(missingRes.status).toBe(404);
    });

    it('logs structured reconciliation error and triggers auto-refund for late payment.succeeded', async () => {
      const chunks: string[] = [];
      const logDestination = new Writable({
        write(chunk, _encoding, cb) {
          chunks.push(String(chunk));
          cb();
        },
      });
      const refundSession = vi.fn(async () => ({
        paymentId: PAYMENT_ID,
        status: 'REFUNDED' as const,
        refundedAt: '2026-12-20T10:20:00.000Z',
        webhookDelivered: true,
      }));
      const repo = makeStubRepo({
        processPaymentWebhook: vi.fn(async () => ({
          status: 'processed' as const,
          eventId: EVENT_ID,
          transition: 'noop' as const,
          booking: makeSampleBooking({ status: 'expired' }),
          latePaymentReconciliation: {
            bookingId: BOOKING_ID,
            bookingCode: 'CNM-8X4K2P9Q',
            bookingStatus: 'expired' as const,
            paymentTransactionId: PAYMENT_ID,
            eventId: EVENT_ID,
            amountVnd: 75000,
          },
        })),
      });
      const app = buildTestApp({
        repo,
        paymentClient: makeStubPaymentClient({ refundSession }),
        logDestination,
      });
      const { timestamp, rawBody, signature } = buildSignedWebhookPayload();

      const res = await request(app)
        .post('/api/v1/internal/webhooks/payment')
        .set('Content-Type', 'application/json')
        .set('X-Request-Id', 'req-late-1')
        .set('X-Webhook-Timestamp', String(timestamp))
        .set('X-Webhook-Event-Id', EVENT_ID)
        .set('X-Webhook-Signature', signature)
        .send(rawBody.toString('utf8'));

      expect(res.status).toBe(200);
      expect(refundSession).toHaveBeenCalledWith({
        paymentId: PAYMENT_ID,
        idempotencyKey: `late-payment-refund-${PAYMENT_ID}`,
        reason: 'Auto-refund: late payment after booking expired',
        requestId: 'req-late-1',
      });
      const logEntries = chunks
        .join('')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(
        logEntries.some(
          (e) =>
            e.requiresReconciliation === true &&
            e.bookingCode === 'CNM-8X4K2P9Q' &&
            e.paymentId === PAYMENT_ID,
        ),
      ).toBe(true);
    });

    it('enqueues ticket notification retry in outbox when Notification Service fails after confirmation', async () => {
      const enqueueTicketNotificationRetry = vi.fn(async () => undefined);
      const repo = makeStubRepo({ enqueueTicketNotificationRetry });
      const notificationClient = makeStubNotificationClient({
        sendNotification: vi.fn(async () => {
          throw new Error('Notification cold-start timeout');
        }),
      });
      const app = buildTestApp({ repo, notificationClient });
      const { timestamp, rawBody, signature } = buildSignedWebhookPayload();

      const res = await request(app)
        .post('/api/v1/internal/webhooks/payment')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Timestamp', String(timestamp))
        .set('X-Webhook-Event-Id', EVENT_ID)
        .set('X-Webhook-Signature', signature)
        .send(rawBody.toString('utf8'));

      expect(res.status).toBe(200);
      expect(enqueueTicketNotificationRetry).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingId: BOOKING_ID,
          eventId: EVENT_ID,
          bookingCode: 'CNM-8X4K2P9Q',
          recipientEmail: 'customer@example.com',
          lastError: 'Notification cold-start timeout',
        }),
      );
    });

    it('logs reconciliation error when payment.refunded conflicts with checked-in ticket', async () => {
      const chunks: string[] = [];
      const logDestination = new Writable({
        write(chunk, _encoding, cb) {
          chunks.push(String(chunk));
          cb();
        },
      });
      const repo = makeStubRepo({
        processPaymentWebhook: vi.fn(async () => ({
          status: 'processed' as const,
          eventId: EVENT_ID,
          transition: 'noop' as const,
          booking: makeSampleBooking({ status: 'confirmed' }),
          checkedInRefundConflict: {
            bookingId: BOOKING_ID,
            bookingCode: 'CNM-8X4K2P9Q',
            bookingStatus: 'confirmed' as const,
            paymentTransactionId: PAYMENT_ID,
            eventId: EVENT_ID,
            amountVnd: 75000,
          },
        })),
      });
      const app = buildTestApp({ repo, logDestination });
      const { timestamp, rawBody, signature } = buildSignedWebhookPayload({
        eventType: 'payment.refunded',
        status: 'refunded',
      });

      const res = await request(app)
        .post('/api/v1/internal/webhooks/payment')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Timestamp', String(timestamp))
        .set('X-Webhook-Event-Id', EVENT_ID)
        .set('X-Webhook-Signature', signature)
        .send(rawBody.toString('utf8'));

      expect(res.status).toBe(200);
      expect(chunks.join('')).toContain('Blocked payment.refunded webhook');
    });

    it('calls refundSession on cancelling confirmed booking, handles failure cleanly, skips for pending_payment, and rate limits cancel', async () => {
      const refundSession = vi.fn(async () => ({
        paymentId: PAYMENT_ID,
        status: 'REFUNDED' as const,
        refundedAt: '2026-12-20T10:03:00.000Z',
        webhookDelivered: true,
      }));
      const repo = makeStubRepo();
      const authConfig = makeAuthConfig();
      const { token } = await signAccessToken(
        { userId: CUSTOMER_ID, role: 'customer', cinemaId: null },
        authConfig,
      );
      const app = buildTestApp({
        repo,
        paymentClient: makeStubPaymentClient({ refundSession }),
        lookupRateLimitMax: 2,
      });

      const confirmedCancel = await request(app)
        .post('/api/v1/bookings/CNM-8X4K2P9Q/cancel')
        .set('Authorization', `Bearer ${token}`)
        .set('X-Request-Id', 'req-cancel-1')
        .send({ reason: 'Schedule conflict' });
      expect(confirmedCancel.status).toBe(200);
      expect(confirmedCancel.body.status).toBe('cancelled');
      expect(refundSession).toHaveBeenCalledWith({
        paymentId: PAYMENT_ID,
        idempotencyKey: `refund-booking-${BOOKING_ID}`,
        reason: 'Schedule conflict',
        requestId: 'req-cancel-1',
      });

      // Payment failure on refund must NOT mark booking refunded or break cancel response
      refundSession.mockRejectedValueOnce(new AppError(502, 'PAYMENT_REFUND_FAILED', 'Boom'));
      const chunks: string[] = [];
      const failLog = new Writable({
        write(chunk, _encoding, cb) {
          chunks.push(String(chunk));
          cb();
        },
      });
      const failApp = buildTestApp({
        repo,
        paymentClient: makeStubPaymentClient({ refundSession }),
        logDestination: failLog,
      });
      const failedRefundCancel = await request(failApp)
        .post('/api/v1/bookings/CNM-8X4K2P9Q/cancel')
        .set('Authorization', `Bearer ${token}`)
        .send({ reason: 'Schedule conflict' });
      expect(failedRefundCancel.status).toBe(200);
      expect(failedRefundCancel.body.status).toBe('cancelled');
      expect(chunks.join('')).toContain('requiresRefundReconciliation');

      // pending_payment cancellation must NOT call refundSession
      refundSession.mockClear();
      const pendingRepo = makeStubRepo({
        cancelBooking: vi.fn(async () => ({
          booking: makeSampleBooking({ status: 'cancelled' }),
          previousStatus: 'pending_payment' as const,
          notificationContext: {
            bookingCode: 'CNM-8X4K2P9Q',
            customerName: 'Nguyen Van A',
            customerEmail: 'customer@example.com',
            movieTitle: 'Galaxy Odyssey',
            cinemaName: 'Aura Dong Khoi',
            screenName: 'Phong 01',
            startsAt: '2026-12-20T19:30:00.000Z',
            totalAmountVnd: 75000,
            seats: [
              { seatCode: 'A1', seatType: 'standard', unitPriceVnd: 75000, ticketQrCode: null },
            ],
            cancellationReason: null,
          },
        })),
      });
      const pendingApp = buildTestApp({
        repo: pendingRepo,
        paymentClient: makeStubPaymentClient({ refundSession }),
      });
      await request(pendingApp)
        .post('/api/v1/bookings/CNM-8X4K2P9Q/cancel')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(refundSession).not.toHaveBeenCalled();

      // 2nd and 3rd calls on rate-limited app -> 2nd ok (200), 3rd blocked (429)
      expect(
        (
          await request(app)
            .post('/api/v1/bookings/CNM-8X4K2P9Q/cancel')
            .set('Authorization', `Bearer ${token}`)
            .send({})
        ).status,
      ).toBe(200);
      const limitedRes = await request(app)
        .post('/api/v1/bookings/CNM-8X4K2P9Q/cancel')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(limitedRes.status).toBe(429);
      expect(limitedRes.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    });
  });

  describe('createKnexBookingsRepository (mocked Knex pg client)', () => {
    function makeMockKnex(
      handler: (sql: string, values: unknown[]) => { rows: unknown[]; command?: string },
    ) {
      const queries: Array<{ text: string; values: unknown[] }> = [];
      const db = knex({ client: 'pg', connection: {} });
      const client = db.client as {
        acquireConnection: () => Promise<unknown>;
        releaseConnection: () => Promise<void>;
      };
      client.acquireConnection = async () => ({
        query(
          queryObj: string | { text: string; values?: unknown[] },
          cb: (err: Error | null, res?: unknown) => void,
        ) {
          const text = typeof queryObj === 'string' ? queryObj : queryObj.text;
          const values = typeof queryObj === 'string' ? [] : (queryObj.values ?? []);
          const normalized = text.trim().toLowerCase();
          queries.push({ text: normalized, values });
          if (normalized === 'begin;' || normalized === 'commit;' || normalized === 'rollback;') {
            cb(null, { command: normalized, rows: [], rowCount: 0 });
            return;
          }
          const result = handler(normalized, values);
          cb(null, {
            command: result.command ?? 'SELECT',
            rows: result.rows,
            rowCount: result.rows.length,
          });
        },
      });
      client.releaseConnection = async () => {};
      return { db, queries };
    }

    const sampleBookingRow = {
      id: BOOKING_ID,
      booking_code: 'CNM-8X4K2P9Q',
      showtime_id: SHOWTIME_ID,
      cinema_id: CINEMA_HCM,
      user_id: null,
      customer_name: 'Nguyen Van A',
      customer_email: 'guest@example.com',
      customer_phone: '0901234567',
      guest_manage_token_hash: hashGuestManageToken('gst_0123456789abcdef0123456789abcdef'),
      status: 'pending_payment',
      seats_total_vnd: 75000,
      concessions_total_vnd: 50000,
      total_amount_vnd: 125000,
      payment_transaction_id: null,
      payment_expires_at: '2099-01-01T12:10:00.000Z',
      confirmed_at: null,
      cancelled_at: null,
      cancellation_reason: null,
      created_at: '2099-01-01T12:00:00.000Z',
      updated_at: '2099-01-01T12:00:00.000Z',
    };

    const sampleBookingSeatRow = {
      id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
      booking_id: BOOKING_ID,
      showtime_id: SHOWTIME_ID,
      seat_id: SEAT_1,
      seat_code_snapshot: 'A1',
      seat_type_snapshot: 'standard',
      unit_price_vnd: 75000,
      status: 'pending_payment',
      ticket_qr_code: null,
      checked_in_at: null,
      checked_in_by: null,
      created_at: '2099-01-01T12:00:00.000Z',
    };

    const sampleBookingConcessionRow = {
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
      booking_id: BOOKING_ID,
      concession_item_id: 'ffffffff-ffff-4fff-8fff-fffffffffff1',
      item_name_snapshot: 'Combo Solo',
      quantity: 1,
      unit_price_vnd: 50000,
      line_total_vnd: 50000,
    };

    it('createPendingBooking computes server prices, inserts booking/seats/concessions, and deletes holds', async () => {
      const { db, queries } = makeMockKnex((sql) => {
        if (sql.includes('from "showtimes" as "st"')) {
          return { rows: [SAMPLE_SHOWTIME_META_ROW] };
        }
        if (sql.includes('from "showtimes"')) {
          return {
            rows: [
              {
                id: SHOWTIME_ID,
                cinema_id: CINEMA_HCM,
                format: '2D',
                starts_at: '2027-06-14T12:30:00.000Z',
                status: 'on_sale',
              },
            ],
          };
        }
        if (sql.includes('from "seat_holds"')) {
          return {
            rows: [
              {
                seat_id: SEAT_1,
                seat_code: 'A1',
                seat_type: 'standard',
                user_id: null,
                expires_at: '2027-06-14T12:10:00.000Z',
              },
            ],
          };
        }
        if (sql.includes('from "pricing_rules"')) {
          return {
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
          };
        }
        if (sql.includes('from "concession_items"')) {
          return {
            rows: [
              {
                id: 'ffffffff-ffff-4fff-8fff-fffffffffff1',
                name: 'Combo Solo',
                price_vnd: 50000,
              },
            ],
          };
        }
        if (sql.startsWith('insert into "bookings"')) {
          return { command: 'INSERT', rows: [sampleBookingRow] };
        }
        if (sql.startsWith('insert into "booking_seats"')) {
          return { command: 'INSERT', rows: [sampleBookingSeatRow] };
        }
        if (sql.startsWith('insert into "booking_concessions"')) {
          return { command: 'INSERT', rows: [sampleBookingConcessionRow] };
        }
        return { rows: [] };
      });

      try {
        const repo = createKnexBookingsRepository(db);
        const result = await repo.createPendingBooking({
          showtimeId: SHOWTIME_ID,
          holdToken: HOLD_TOKEN,
          customerName: 'Nguyen Van A',
          customerEmail: 'guest@example.com',
          customerPhone: '0901234567',
          concessions: [{ concessionItemId: 'ffffffff-ffff-4fff-8fff-fffffffffff1', quantity: 1 }],
        });

        expect(result.booking.totalAmountVnd).toBe(125000);
        expect(result.booking.showtime).toEqual(SAMPLE_SHOWTIME_SUMMARY);
        expect(result.guestManageToken).toMatch(/^gst_/);
        expect(queries.some((q) => q.text.startsWith('delete from "seat_holds"'))).toBe(true);
      } finally {
        await db.destroy();
      }
    });

    it('createPendingBooking rejects authenticated users and guests exceeding active pending seat limit', async () => {
      const makePendingCapMock = (pendingCount: number, holdUserId: string | null) =>
        makeMockKnex((sql) => {
          if (sql.includes('from "showtimes"')) {
            return {
              rows: [
                {
                  id: SHOWTIME_ID,
                  cinema_id: CINEMA_HCM,
                  format: '2D',
                  starts_at: '2027-06-14T12:30:00.000Z',
                  status: 'on_sale',
                },
              ],
            };
          }
          if (sql.includes('from "seat_holds"')) {
            return {
              rows: [
                {
                  seat_id: SEAT_1,
                  seat_code: 'A1',
                  seat_type: 'standard',
                  user_id: holdUserId,
                  expires_at: '2027-06-14T12:10:00.000Z',
                },
              ],
            };
          }
          if (sql.includes('count(*)') && sql.includes('from "booking_seats"')) {
            return { rows: [{ count: String(pendingCount) }] };
          }
          return { rows: [] };
        });

      const userMock = makePendingCapMock(8, CUSTOMER_ID);
      try {
        const repo = createKnexBookingsRepository(userMock.db);
        await expect(
          repo.createPendingBooking({
            showtimeId: SHOWTIME_ID,
            holdToken: HOLD_TOKEN,
            userId: CUSTOMER_ID,
            customerName: 'Nguyen Van A',
            customerEmail: 'customer@example.com',
            customerPhone: '0901234567',
            concessions: [],
          }),
        ).rejects.toMatchObject({
          statusCode: 429,
          code: 'SEAT_HOLD_LIMIT_EXCEEDED',
        });

        const capQuery = userMock.queries.find((q) =>
          q.text.toLowerCase().includes('from "booking_seats"'),
        );
        expect(capQuery?.text.toLowerCase()).toContain('"b"."user_id" = $1');
        expect(userMock.queries.some((q) => q.text.startsWith('insert into "bookings"'))).toBe(
          false,
        );
      } finally {
        await userMock.db.destroy();
      }

      const guestMock = makePendingCapMock(8, null);
      try {
        const repo = createKnexBookingsRepository(guestMock.db);
        await expect(
          repo.createPendingBooking({
            showtimeId: SHOWTIME_ID,
            holdToken: HOLD_TOKEN,
            customerName: 'Guest Loop',
            customerEmail: 'Guest@Example.com',
            customerPhone: '0901234567',
            concessions: [],
          }),
        ).rejects.toMatchObject({
          statusCode: 429,
          code: 'SEAT_HOLD_LIMIT_EXCEEDED',
        });

        const capQuery = guestMock.queries.find((q) =>
          q.text.toLowerCase().includes('from "booking_seats"'),
        );
        const capSql = capQuery?.text.toLowerCase() ?? '';
        expect(capSql).toContain('"b"."user_id" is null');
        expect(capSql).toContain('lower(b.customer_email) = lower($4)');
        expect(capSql).toContain('"b"."customer_phone" = $5');
        expect(guestMock.queries.some((q) => q.text.startsWith('insert into "bookings"'))).toBe(
          false,
        );
      } finally {
        await guestMock.db.destroy();
      }
    });

    it('listBookings, getBookingByCode, lookupPublicBooking, attachPaymentSession, and markBookingPaymentInitFailed query cleanly', async () => {
      const { db, queries } = makeMockKnex((sql) => {
        if (sql.includes('count(*)') && sql.includes('from "bookings"')) {
          return { rows: [{ count: '1' }] };
        }
        if (sql.startsWith('update "bookings"')) {
          return {
            command: 'UPDATE',
            rows: [{ ...sampleBookingRow, payment_transaction_id: PAYMENT_ID }],
          };
        }
        if (sql.includes('from "bookings"')) {
          return { rows: [sampleBookingRow] };
        }
        if (sql.includes('from "booking_seats"')) {
          return { rows: [sampleBookingSeatRow] };
        }
        if (sql.includes('from "showtimes" as "st"')) {
          return { rows: [SAMPLE_SHOWTIME_META_ROW] };
        }
        if (sql.includes('from "booking_concessions"')) {
          return { rows: [sampleBookingConcessionRow] };
        }
        return { rows: [] };
      });

      try {
        const repo = createKnexBookingsRepository(db);
        const listed = await repo.listBookings({
          actorRole: 'manager',
          actorUserId: CUSTOMER_ID,
          scopedCinemaId: CINEMA_HCM,
          query: { page: 1, pageSize: 20 },
        });
        expect(listed.data).toHaveLength(1);
        expect(listed.data[0]?.showtime).toEqual(SAMPLE_SHOWTIME_SUMMARY);
        expect(listed.pagination.totalItems).toBe(1);

        const attached = await repo.attachPaymentSession(
          BOOKING_ID,
          PAYMENT_ID,
          '2099-01-01T12:10:00.000Z',
        );
        expect(attached.paymentTransactionId).toBe(PAYMENT_ID);
        const attachQuery = queries.find((q) => {
          const lower = q.text.toLowerCase();
          return lower.startsWith('update "bookings"') && lower.includes('least(');
        });
        expect(attachQuery).toBeDefined();

        await repo.markBookingPaymentInitFailed(BOOKING_ID, 'Timeout');
        expect(queries.some((q) => q.text.startsWith('update "booking_seats"'))).toBe(true);

        const lookupOk = await repo.lookupPublicBooking(
          'CNM-8X4K2P9Q',
          'gst_0123456789abcdef0123456789abcdef',
        );
        expect(lookupOk?.maskedCustomerEmail).toBe('gu***@example.com');

        const lookupBadToken = await repo.lookupPublicBooking(
          'CNM-8X4K2P9Q',
          'gst_wrong_token_123456',
        );
        expect(lookupBadToken).toBeNull();

        const forbiddenNull = await repo.getBookingByCode('CNM-8X4K2P9Q', {
          role: 'manager',
          userId: CUSTOMER_ID,
          cinemaId: null,
        });
        expect(forbiddenNull).toBeNull();
      } finally {
        await db.destroy();
      }
    });

    it('filters staff queries strictly by user_id (never cinema_id) in Knex repository', async () => {
      const staffUserId = '44444444-4444-4444-8444-444444444401';
      const { db, queries } = makeMockKnex((sql) => {
        if (sql.includes('count(*)') && sql.includes('from "bookings"')) {
          return { rows: [{ count: '0' }] };
        }
        return { rows: [] };
      });

      try {
        const repo = createKnexBookingsRepository(db);
        const listResult = await repo.listBookings({
          actorRole: 'staff',
          actorUserId: staffUserId,
          scopedCinemaId: CINEMA_HCM,
          query: { page: 1, pageSize: 20, cinemaId: CINEMA_HCM },
        });
        expect(listResult.data).toHaveLength(0);

        const detailResult = await repo.getBookingByCode('CNM-8X4K2P9Q', {
          role: 'staff',
          userId: staffUserId,
          cinemaId: CINEMA_HCM,
        });
        expect(detailResult).toBeNull();

        const listQueries = queries.filter((q) => q.text.includes('from "bookings"'));
        expect(listQueries.length).toBeGreaterThanOrEqual(3);
        for (const q of listQueries) {
          expect(q.text).toContain('"user_id" =');
          expect(q.text).not.toContain('"cinema_id" =');
          expect(q.values).toContain(staffUserId);
        }
      } finally {
        await db.destroy();
      }
    });

    it('lookupPublicBooking gates QR exposure by guest token and booking status while keeping PII masked', async () => {
      const signingKey = deriveGuestManageSigningKey(TEST_SECRET);
      const checkoutToken = 'gst_0123456789abcdef0123456789abcdef';
      const storedHash = hashGuestManageToken(checkoutToken);
      const fixedNow = new Date('2026-12-20T10:00:00.000Z');
      const emailToken = issueSignedGuestManageToken({
        bookingCode: 'CNM-8X4K2P9Q',
        storedHash,
        signingKey,
        showtimeEndsAt: '2026-12-21T12:00:00.000Z',
        now: fixedNow,
      });

      let currentBookingRow: Record<string, unknown> = {
        ...sampleBookingRow,
        status: 'confirmed',
        confirmed_at: '2026-12-20T10:00:00.000Z',
      };
      let currentSeatRow: Record<string, unknown> = {
        ...sampleBookingSeatRow,
        status: 'confirmed',
        ticket_qr_code: 'TKT-00112233445566778899AABBCCDDEEFF',
      };

      const { db } = makeMockKnex((sql) => {
        if (sql.includes('from "bookings"')) return { rows: [currentBookingRow] };
        if (sql.includes('from "booking_seats"')) return { rows: [currentSeatRow] };
        if (sql.includes('from "booking_concessions"')) return { rows: [] };
        if (sql.includes('from "showtimes" as "st"')) return { rows: [SAMPLE_SHOWTIME_META_ROW] };
        return { rows: [] };
      });

      try {
        const repo = createKnexBookingsRepository(db, undefined, () => fixedNow, {
          guestManageSigningKey: signingKey,
        });

        const publicLookup = await repo.lookupPublicBooking('CNM-8X4K2P9Q');
        expect(publicLookup?.canManage).toBe(false);
        expect(publicLookup?.showtime).toEqual(SAMPLE_SHOWTIME_SUMMARY);
        expect(publicLookup?.maskedCustomerEmail).toBe('gu***@example.com');
        expect(publicLookup?.seats[0]?.ticketQrCode).toBeNull();

        const checkoutLookup = await repo.lookupPublicBooking('CNM-8X4K2P9Q', checkoutToken);
        expect(checkoutLookup?.canManage).toBe(true);
        expect(checkoutLookup?.seats[0]?.ticketQrCode).toBe('TKT-00112233445566778899AABBCCDDEEFF');

        const emailLookup = await repo.lookupPublicBooking('CNM-8X4K2P9Q', emailToken.rawToken);
        expect(emailLookup?.canManage).toBe(true);
        expect(emailLookup?.seats[0]?.ticketQrCode).toBe('TKT-00112233445566778899AABBCCDDEEFF');

        const expiredRepo = createKnexBookingsRepository(
          db,
          undefined,
          () => new Date('2026-12-23T00:00:00.000Z'),
          { guestManageSigningKey: signingKey },
        );
        expect(
          await expiredRepo.lookupPublicBooking('CNM-8X4K2P9Q', emailToken.rawToken),
        ).toBeNull();

        currentBookingRow = { ...currentBookingRow, status: 'cancelled' };
        currentSeatRow = { ...currentSeatRow, status: 'cancelled' };
        const cancelledLookup = await repo.lookupPublicBooking('CNM-8X4K2P9Q', checkoutToken);
        expect(cancelledLookup?.canManage).toBe(true);
        expect(cancelledLookup?.seats[0]?.ticketQrCode).toBeNull();
      } finally {
        await db.destroy();
      }
    });

    it('cancelBooking enforces guest token & policy and processPaymentWebhook issues opaque QR and email token for guests only', async () => {
      const signingKey = deriveGuestManageSigningKey(TEST_SECRET);
      const fixedNow = new Date('2026-12-20T10:00:00.000Z');
      let claimRows: Array<{ event_id: string }> = [{ event_id: EVENT_ID }];
      const updatedSeats: Array<{ ticket_qr_code?: string }> = [];
      const { db } = makeMockKnex((sql, values) => {
        if (sql.includes('from "bookings"')) {
          return { rows: [sampleBookingRow] };
        }
        if (sql.includes('from "showtimes" as "st"')) {
          return {
            rows: [
              {
                id: SHOWTIME_ID,
                movie_id: MOVIE_ID,
                cinema_id: CINEMA_HCM,
                screen_id: SCREEN_ID,
                format: '2D',
                starts_at: '2099-06-14T12:30:00.000Z',
                ends_at: '2099-06-14T14:30:00.000Z',
                status: 'on_sale',
                movie_title: 'Galaxy Odyssey',
                cinema_name: 'Aura Dong Khoi',
                screen_name: 'Phong 01',
              },
            ],
          };
        }
        if (sql.includes('from "booking_seats"')) {
          return { rows: [sampleBookingSeatRow] };
        }
        if (sql.includes('from "booking_concessions"')) {
          return { rows: [] };
        }
        if (sql.startsWith('update "booking_seats"')) {
          const qrArg = values.find(
            (val): val is string => typeof val === 'string' && val.startsWith('TKT-'),
          );
          updatedSeats.push(qrArg ? { ticket_qr_code: qrArg } : {});
          return { command: 'UPDATE', rows: [] };
        }
        if (sql.startsWith('update "bookings"')) {
          return {
            command: 'UPDATE',
            rows: [
              {
                ...sampleBookingRow,
                status: 'confirmed',
                confirmed_at: '2026-12-20T10:01:00.000Z',
              },
            ],
          };
        }
        if (sql.includes('insert into processed_webhook_events')) {
          return { command: 'INSERT', rows: claimRows };
        }
        return { rows: [] };
      });

      try {
        const repo = createKnexBookingsRepository(db, undefined, () => fixedNow, {
          guestManageSigningKey: signingKey,
        });
        const cancelled = await repo.cancelBooking({
          bookingCode: 'CNM-8X4K2P9Q',
          guestManageToken: 'gst_0123456789abcdef0123456789abcdef',
          reason: 'Schedule conflict',
        });
        expect(cancelled.notificationContext.movieTitle).toBe('Galaxy Odyssey');
        updatedSeats.length = 0;

        const confirmed = await repo.processPaymentWebhook({
          eventId: EVENT_ID,
          eventType: 'payment.succeeded',
          transactionId: PAYMENT_ID,
          bookingId: BOOKING_ID,
          bookingCode: 'CNM-8X4K2P9Q',
          amountVnd: 125000,
          currency: 'VND',
          provider: 'mock_gateway',
          status: 'succeeded',
          occurredAt: '2026-12-20T10:01:00.000Z',
          failureReason: null,
        });
        expect(confirmed.status).toBe('processed');
        if (confirmed.status === 'processed') {
          expect(confirmed.transition).toBe('confirmed');
          expect(updatedSeats[0]?.ticket_qr_code).toMatch(/^TKT-[0-9A-F]{32}$/);
          expect(updatedSeats[0]?.ticket_qr_code).not.toContain('CNM-8X4K2P9Q');
          expect(updatedSeats[0]?.ticket_qr_code).not.toMatch(/-A1$/);
          expect(confirmed.notificationContext?.guestManageToken).toMatch(/^gst_v1\./);
          expect(confirmed.notificationContext?.guestManageExpiresAt).toBe(
            '2099-06-15T14:30:00.000Z',
          );
        }

        claimRows = [];
        const dup = await repo.processPaymentWebhook({
          eventId: EVENT_ID,
          eventType: 'payment.succeeded',
          transactionId: PAYMENT_ID,
          bookingId: BOOKING_ID,
          bookingCode: 'CNM-8X4K2P9Q',
          amountVnd: 125000,
          currency: 'VND',
          provider: 'mock_gateway',
          status: 'succeeded',
          occurredAt: '2026-12-20T10:01:00.000Z',
          failureReason: null,
        });
        expect(dup).toEqual({ status: 'duplicate', eventId: EVENT_ID });
      } finally {
        await db.destroy();
      }
    });

    it('listBookings batches showtime metadata lookup with deduplicated IDs (no N+1)', async () => {
      const bookingRows = [
        {
          ...sampleBookingRow,
          id: BOOKING_ID,
          booking_code: 'CNM-BATCH001',
          showtime_id: SHOWTIME_ID,
        },
        {
          ...sampleBookingRow,
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
          booking_code: 'CNM-BATCH002',
          showtime_id: SHOWTIME_ID,
        },
        {
          ...sampleBookingRow,
          id: BOOKING_2_ID,
          booking_code: 'CNM-BATCH003',
          showtime_id: SHOWTIME_2_ID,
          cinema_id: CINEMA_HN,
        },
      ];
      const showtime2MetaRow = {
        ...SAMPLE_SHOWTIME_META_ROW,
        id: SHOWTIME_2_ID,
        cinema_id: CINEMA_HN,
        cinema_name: 'AURA Tan Phu',
        movie_title: 'Me Min',
        format: 'IMAX' as const,
        starts_at: '2026-12-21T13:00:00.000Z',
        ends_at: '2026-12-21T15:10:00.000Z',
      };

      const { db, queries } = makeMockKnex((sql) => {
        if (sql.includes('count(*)') && sql.includes('from "bookings"')) {
          return { rows: [{ count: '3' }] };
        }
        if (sql.includes('from "bookings"')) {
          return { rows: bookingRows };
        }
        if (sql.includes('from "booking_seats"')) {
          return { rows: [sampleBookingSeatRow] };
        }
        if (sql.includes('from "booking_concessions"')) {
          return { rows: [] };
        }
        if (sql.includes('from "showtimes" as "st"')) {
          return { rows: [SAMPLE_SHOWTIME_META_ROW, showtime2MetaRow] };
        }
        return { rows: [] };
      });

      try {
        const repo = createKnexBookingsRepository(db);
        const result = await repo.listBookings({
          actorRole: 'admin',
          actorUserId: CUSTOMER_ID,
          scopedCinemaId: null,
          query: { page: 1, pageSize: 20 },
        });

        expect(result.data).toHaveLength(3);
        expect(result.data[0]?.showtime.movieTitle).toBe('Galaxy Odyssey');
        expect(result.data[1]?.showtime.movieTitle).toBe('Galaxy Odyssey');
        expect(result.data[2]?.showtime.movieTitle).toBe('Me Min');
        expect(result.data[2]?.showtime.format).toBe('IMAX');

        const showtimeQueries = queries.filter((q) => q.text.includes('from "showtimes" as "st"'));
        expect(showtimeQueries).toHaveLength(1);
        expect(showtimeQueries[0]?.values).toEqual([SHOWTIME_ID, SHOWTIME_2_ID]);
      } finally {
        await db.destroy();
      }
    });

    it('createPendingBooking locks only seat_holds (FOR UPDATE OF "sh") and uses injected now()', async () => {
      const fixedNow = new Date('2027-06-14T12:00:00.000Z');
      const { db, queries } = makeMockKnex((sql) => {
        if (sql.includes('from "showtimes" as "st"')) {
          return { rows: [SAMPLE_SHOWTIME_META_ROW] };
        }
        if (sql.includes('from "showtimes"')) {
          return {
            rows: [
              {
                id: SHOWTIME_ID,
                cinema_id: CINEMA_HCM,
                format: '2D',
                starts_at: '2027-06-14T12:30:00.000Z',
                status: 'on_sale',
              },
            ],
          };
        }
        if (sql.includes('from "seat_holds"')) {
          return {
            rows: [
              {
                seat_id: SEAT_1,
                seat_code: 'A1',
                seat_type: 'standard',
                user_id: null,
                expires_at: '2027-06-14T12:10:00.000Z',
              },
            ],
          };
        }
        if (sql.includes('from "pricing_rules"')) {
          return {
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
          };
        }
        if (sql.startsWith('insert into "bookings"')) {
          return { command: 'INSERT', rows: [sampleBookingRow] };
        }
        if (sql.startsWith('insert into "booking_seats"')) {
          return { command: 'INSERT', rows: [sampleBookingSeatRow] };
        }
        return { rows: [] };
      });

      try {
        const repo = createKnexBookingsRepository(db, undefined, () => fixedNow);
        await repo.createPendingBooking({
          showtimeId: SHOWTIME_ID,
          holdToken: HOLD_TOKEN,
          customerName: 'Clock Test',
          customerEmail: 'clock@example.com',
          customerPhone: '0901234567',
          concessions: [],
        });

        const holdLockQuery = queries.find((q) => {
          const lower = q.text.toLowerCase();
          return lower.includes('from "seat_holds" as "sh"') && lower.includes('for update');
        });
        expect(holdLockQuery?.text.toLowerCase()).toContain('for update of "sh"');
        expect(holdLockQuery?.values).toContain(fixedNow.toISOString());
      } finally {
        await db.destroy();
      }
    });

    it('processPaymentWebhook blocks payment.refunded on checked-in booking and flags late payment.succeeded', async () => {
      let currentStatus: 'confirmed' | 'expired' = 'confirmed';
      let hasCheckedInSeat = true;
      const { db, queries } = makeMockKnex((sql) => {
        if (sql.toLowerCase().includes('insert into processed_webhook_events')) {
          return { rows: [{ event_id: EVENT_ID }] };
        }
        if (sql.includes('from "bookings"')) {
          return {
            rows: [
              {
                ...sampleBookingRow,
                status: currentStatus,
                payment_transaction_id: PAYMENT_ID,
              },
            ],
          };
        }
        if (sql.includes('from "booking_seats"') && sql.toLowerCase().includes('is not null')) {
          return {
            rows: hasCheckedInSeat ? [{ id: sampleBookingSeatRow.id }] : [],
          };
        }
        if (sql.includes('from "booking_seats"')) {
          return { rows: [sampleBookingSeatRow] };
        }
        if (sql.includes('from "booking_concessions"')) {
          return { rows: [] };
        }
        if (sql.includes('from "showtimes" as "st"')) {
          return { rows: [SAMPLE_SHOWTIME_META_ROW] };
        }
        return { rows: [] };
      });

      try {
        const repo = createKnexBookingsRepository(db);
        const blocked = await repo.processPaymentWebhook({
          eventId: EVENT_ID,
          eventType: 'payment.refunded',
          transactionId: PAYMENT_ID,
          bookingId: BOOKING_ID,
          bookingCode: 'CNM-8X4K2P9Q',
          amountVnd: 125000,
          currency: 'VND',
          provider: 'mock_gateway',
          status: 'refunded',
          occurredAt: '2026-12-20T10:05:00.000Z',
          failureReason: null,
        });
        expect(blocked.status).toBe('processed');
        if (blocked.status === 'processed') {
          expect(blocked.transition).toBe('noop');
          expect(blocked.checkedInRefundConflict?.bookingCode).toBe('CNM-8X4K2P9Q');
        }
        expect(queries.some((q) => q.text.toLowerCase().startsWith('update "bookings"'))).toBe(
          false,
        );

        currentStatus = 'expired';
        hasCheckedInSeat = false;
        const late = await repo.processPaymentWebhook({
          eventId: EVENT_ID,
          eventType: 'payment.succeeded',
          transactionId: PAYMENT_ID,
          bookingId: BOOKING_ID,
          bookingCode: 'CNM-8X4K2P9Q',
          amountVnd: 125000,
          currency: 'VND',
          provider: 'mock_gateway',
          status: 'succeeded',
          occurredAt: '2026-12-20T10:20:00.000Z',
          failureReason: null,
        });
        expect(late.status).toBe('processed');
        if (late.status === 'processed') {
          expect(late.transition).toBe('noop');
          expect(late.latePaymentReconciliation).toMatchObject({
            bookingId: BOOKING_ID,
            bookingStatus: 'expired',
            paymentTransactionId: PAYMENT_ID,
          });
        }
      } finally {
        await db.destroy();
      }
    });
  });
});
