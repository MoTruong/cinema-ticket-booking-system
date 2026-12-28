import { Writable } from 'node:stream';
import type { SendNotificationRequest } from '@ctbs/shared';
import type { Express } from 'express';
import type { Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadAuthConfig, signAccessToken, type AuthConfig } from '../src/auth/index.js';
import { parseApiEnv } from '../src/config/env.js';
import { createDbClient } from '../src/db/client.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import { createLogger } from '../src/lib/logger.js';
import type { NotificationClient } from '../src/lib/notification-client.js';
import type { PaymentClient } from '../src/lib/payment-client.js';
import { signPaymentWebhook } from '../src/lib/payment-webhook.js';
import { retryDueTicketNotifications } from '../src/repositories/bookings.js';
import { expireOverduePendingBookings } from '../src/repositories/booking-expiration.js';
import { createKnexSeatHoldsShowtimesRepository } from '../src/repositories/seat-holds-showtimes.js';

const hasTestDatabase = Boolean(process.env.API_TEST_DATABASE_URL?.trim());

const TEST_SECRET = '0123456789abcdef0123456789abcdef-cinema-secret';
const WEBHOOK_SECRET = 'fedcba9876543210fedcba9876543210';

const TEST_IDS = {
  showtime: 'cccccccc-cccc-4ccc-8ccc-cccccccccc01',
  showtimeTanPhu: 'cccccccc-cccc-4ccc-8ccc-cccccccccc11',
  paymentId: 'cccccccc-cccc-4ccc-8ccc-cccccccccc02',
  webhookEventSuccess: 'cccccccc-cccc-4ccc-8ccc-cccccccccc03',
  webhookEventGuestB: 'cccccccc-cccc-4ccc-8ccc-cccccccccc04',
  webhookEventMember: 'cccccccc-cccc-4ccc-8ccc-cccccccccc05',
  webhookEventPolicy: 'cccccccc-cccc-4ccc-8ccc-cccccccccc06',
  webhookEventCheckedIn: 'cccccccc-cccc-4ccc-8ccc-cccccccccc07',
} as const;

const SHOWTIME_STARTS_AT = '2027-07-15T19:30:00+07:00';
const SHOWTIME_ENDS_AT = '2027-07-15T22:00:00+07:00';
const SHOWTIME_TAN_PHU_STARTS_AT = '2027-07-16T20:00:00+07:00';
const SHOWTIME_TAN_PHU_ENDS_AT = '2027-07-16T22:15:00+07:00';

function sendSignedPaymentWebhook(
  app: Express,
  params: {
    eventId: string;
    transactionId: string;
    bookingId: string;
    bookingCode: string;
    amountVnd: number;
    eventType?: 'payment.succeeded' | 'payment.failed' | 'payment.cancelled' | 'payment.refunded';
    status?: 'succeeded' | 'failed' | 'cancelled' | 'refunded';
  },
) {
  const timestamp = Math.floor(Date.now() / 1000);
  const rawBody = Buffer.from(
    JSON.stringify({
      eventId: params.eventId,
      eventType: params.eventType ?? 'payment.succeeded',
      transactionId: params.transactionId,
      bookingId: params.bookingId,
      bookingCode: params.bookingCode,
      amountVnd: params.amountVnd,
      currency: 'VND',
      provider: 'mock_gateway',
      status: params.status ?? 'succeeded',
      occurredAt: new Date().toISOString(),
      failureReason: null,
    }),
    'utf8',
  );
  const signature = signPaymentWebhook(
    { timestamp, eventId: params.eventId, rawBody },
    WEBHOOK_SECRET,
  );
  return request(app)
    .post('/api/v1/internal/webhooks/payment')
    .set('Content-Type', 'application/json')
    .set('X-Webhook-Timestamp', String(timestamp))
    .set('X-Webhook-Event-Id', params.eventId)
    .set('X-Webhook-Signature', signature)
    .send(rawBody.toString('utf8'));
}

describe.skipIf(!hasTestDatabase)(
  'Bookings, Guest Lookup, Cancellation & Payment Webhook (PostgreSQL 17 integration)',
  () => {
    let db: Knex;
    let app: Express;
    let authConfig: AuthConfig;
    let customerToken: string;
    let otherCustomerToken: string;
    let staffToken: string;
    let managerLangDaiHocToken: string;
    let adminToken: string;
    let seatIdsByCode: Map<string, string>;
    let tanPhuSeatIdsByCode: Map<string, string>;
    let notificationClient: NotificationClient;
    let sentNotifications: SendNotificationRequest[];
    let logChunks: string[];
    let currentBookingClock: Date;

    beforeAll(async () => {
      if (!process.env.SEED_DEMO_PASSWORD) {
        process.env.SEED_DEMO_PASSWORD = 'TestDemoPassword123!';
      }

      db = createDbClient('test');
      await db.migrate.latest();
      await db.seed.run();

      await db('processed_webhook_events')
        .whereIn('event_id', [
          TEST_IDS.webhookEventSuccess,
          TEST_IDS.webhookEventGuestB,
          TEST_IDS.webhookEventMember,
          TEST_IDS.webhookEventPolicy,
          TEST_IDS.webhookEventCheckedIn,
        ])
        .del();
      await db('seat_holds')
        .whereIn('showtime_id', [TEST_IDS.showtime, TEST_IDS.showtimeTanPhu])
        .del();
      await db('bookings')
        .whereIn('showtime_id', [TEST_IDS.showtime, TEST_IDS.showtimeTanPhu])
        .del();
      await db('showtimes').whereIn('id', [TEST_IDS.showtime, TEST_IDS.showtimeTanPhu]).del();

      const seatRows = await db<{ id: string; seat_code: string }>('seats')
        .select('id', 'seat_code')
        .where('screen_id', SEED_IDS.screens.langDaiHocRoom1);
      seatIdsByCode = new Map(seatRows.map((row) => [row.seat_code, row.id]));

      const tanPhuSeatRows = await db<{ id: string; seat_code: string }>('seats')
        .select('id', 'seat_code')
        .where('screen_id', SEED_IDS.screens.tanPhuRoom1);
      tanPhuSeatIdsByCode = new Map(tanPhuSeatRows.map((row) => [row.seat_code, row.id]));

      await db('showtimes').insert([
        {
          id: TEST_IDS.showtime,
          movie_id: SEED_IDS.movies.hanhTrinhNganHa,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: SHOWTIME_STARTS_AT,
          ends_at: SHOWTIME_ENDS_AT,
          status: 'on_sale',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
        {
          id: TEST_IDS.showtimeTanPhu,
          movie_id: SEED_IDS.movies.meMin,
          cinema_id: SEED_IDS.cinemas.tanPhu,
          screen_id: SEED_IDS.screens.tanPhuRoom1,
          format: '2D',
          starts_at: SHOWTIME_TAN_PHU_STARTS_AT,
          ends_at: SHOWTIME_TAN_PHU_ENDS_AT,
          status: 'on_sale',
          created_by: SEED_IDS.users.managerTanPhu,
        },
      ]);

      authConfig = loadAuthConfig({
        NODE_ENV: 'test',
        JWT_SECRET: TEST_SECRET,
        JWT_ISSUER: 'cinema-ticket-booking-system',
        JWT_AUDIENCE: 'cinema-ticket-booking-web',
        CORS_ORIGIN: 'http://localhost:5173',
      });

      customerToken = (
        await signAccessToken(
          { userId: SEED_IDS.users.customer, role: 'customer', cinemaId: null },
          authConfig,
        )
      ).token;
      otherCustomerToken = (
        await signAccessToken(
          { userId: SEED_IDS.users.admin, role: 'customer', cinemaId: null },
          authConfig,
        )
      ).token;
      staffToken = (
        await signAccessToken(
          {
            userId: SEED_IDS.users.staffLangDaiHoc,
            role: 'staff',
            cinemaId: SEED_IDS.cinemas.langDaiHoc,
          },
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
      adminToken = (
        await signAccessToken(
          {
            userId: SEED_IDS.users.admin,
            role: 'admin',
            cinemaId: null,
          },
          authConfig,
        )
      ).token;

      const paymentClient: PaymentClient = {
        createSession: vi.fn(async () => ({
          paymentId: TEST_IDS.paymentId,
          status: 'PENDING',
          // Intentionally later than the 10-minute hold to prove attachPaymentSession clamps TTL.
          expiresAt: '2027-07-15T12:30:00.000Z',
          checkoutToken: 'chk_0123456789abcdef0123456789abcdef',
          paymentUrl: `http://localhost:3001/payments/sessions/${TEST_IDS.paymentId}/checkout`,
        })),
        refundSession: vi.fn(async () => ({
          paymentId: TEST_IDS.paymentId,
          status: 'REFUNDED' as const,
          refundedAt: '2027-07-10T10:05:00.000Z',
          webhookDelivered: true,
        })),
      };

      sentNotifications = [];
      notificationClient = {
        sendNotification: vi.fn(async (payload) => {
          sentNotifications.push(payload);
          return {
            notificationId: 'dddddddd-dddd-4ddd-8ddd-dddddddddd01',
            status: 'sent' as const,
          };
        }),
      };

      logChunks = [];
      const logDestination = new Writable({
        write(chunk, _encoding, callback) {
          logChunks.push(String(chunk));
          callback();
        },
      });
      currentBookingClock = new Date('2027-07-10T10:00:00.000Z');

      const env = parseApiEnv({
        NODE_ENV: 'test',
        LOG_LEVEL: 'info',
        CORS_ORIGIN: 'http://localhost:5173',
        RATE_LIMIT_MAX: '500',
      });

      app = createApp({
        env,
        authConfig,
        logger: createLogger({ level: 'info', destination: logDestination }),
        database: db,
        seatHoldsShowtimesRepo: createKnexSeatHoldsShowtimesRepository(
          db,
          undefined,
          () => currentBookingClock,
        ),
        bookingClock: () => currentBookingClock,
        bookingPolicy: {
          createRateLimitMax: 100,
          lookupRateLimitMax: 100,
          checkInRateLimitMax: 100,
        },
        paymentClient,
        notificationClient,
        paymentWebhookConfig: {
          secret: WEBHOOK_SECRET,
          maxAgeSeconds: 300,
        },
      });
    });

    afterAll(async () => {
      if (db) {
        await db('processed_webhook_events')
          .whereIn('event_id', [
            TEST_IDS.webhookEventSuccess,
            TEST_IDS.webhookEventGuestB,
            TEST_IDS.webhookEventMember,
            TEST_IDS.webhookEventPolicy,
            TEST_IDS.webhookEventCheckedIn,
          ])
          .del();
        await db('seat_holds')
          .whereIn('showtime_id', [TEST_IDS.showtime, TEST_IDS.showtimeTanPhu])
          .del();
        await db('bookings')
          .whereIn('showtime_id', [TEST_IDS.showtime, TEST_IDS.showtimeTanPhu])
          .del();
        await db('showtimes').whereIn('id', [TEST_IDS.showtime, TEST_IDS.showtimeTanPhu]).del();
        await db.destroy();
      }
    });

    it('runs end-to-end DB flow: hold -> booking -> webhook opaque QR & email token -> gated lookup -> cancel & seat release -> no token leakage', async () => {
      currentBookingClock = new Date('2027-07-10T10:00:00.000Z');
      const seatA1 = seatIdsByCode.get('A1')!;
      const seatA2 = seatIdsByCode.get('A2')!;

      const holdRes = await request(app)
        .post('/api/v1/seat-holds')
        .send({
          showtimeId: TEST_IDS.showtime,
          seatIds: [seatA1, seatA2],
        });
      expect(holdRes.status).toBe(200);
      const holdToken = holdRes.body.holdToken as string;

      const createRes = await request(app)
        .post('/api/v1/bookings')
        .send({
          showtimeId: TEST_IDS.showtime,
          holdToken,
          customerName: 'Nguyen Van Guest',
          customerEmail: 'guest@example.com',
          customerPhone: '0901234567',
          concessions: [{ concessionItemId: SEED_IDS.concessions.comboSolo, quantity: 1 }],
        });
      expect(createRes.status).toBe(201);
      const booking = createRes.body.booking;
      const checkoutGuestToken = createRes.body.guestManageToken as string;
      expect(booking.status).toBe('pending_payment');
      expect(booking.seats).toHaveLength(2);
      expect(booking.concessions).toHaveLength(1);
      expect(checkoutGuestToken).toMatch(/^gst_/);

      // Hold has been consumed and seats cannot be held by someone else
      const conflictHoldRes = await request(app)
        .post('/api/v1/seat-holds')
        .send({ showtimeId: TEST_IDS.showtime, seatIds: [seatA1] });
      expect(conflictHoldRes.status).toBe(409);

      // Sign and send payment.succeeded webhook
      const notifCountBefore = sentNotifications.length;
      const whRes = await sendSignedPaymentWebhook(app, {
        eventId: TEST_IDS.webhookEventSuccess,
        transactionId: TEST_IDS.paymentId,
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        amountVnd: booking.totalAmountVnd,
      });
      expect(whRes.status).toBe(200);
      expect(whRes.body.status).toBe('processed');

      // Check confirmation email received opaque per-seat QR codes and an expiring guest manage link
      expect(sentNotifications.length).toBe(notifCountBefore + 1);
      const ticketEmail = sentNotifications[sentNotifications.length - 1]!;
      expect(ticketEmail.type).toBe('booking_ticket');
      const emailQrCodes = ticketEmail.payload.ticketQrCodes as string[];
      const emailGuestToken = ticketEmail.payload.guestManageToken as string;
      const emailGuestUrl = ticketEmail.payload.guestManageUrl as string;
      const emailGuestExpiresAt = ticketEmail.payload.guestManageExpiresAt as string;

      expect(emailQrCodes).toHaveLength(2);
      expect(new Set(emailQrCodes).size).toBe(2);
      for (const qr of emailQrCodes) {
        expect(qr).toMatch(/^TKT-[0-9A-F]{32}$/);
        expect(qr).not.toContain(booking.bookingCode);
        expect(qr).not.toMatch(/-(?:A1|A2)$/);
      }
      expect(emailGuestToken).toMatch(/^gst_v1\./);
      expect(emailGuestUrl).toContain(`/tickets/lookup?code=${booking.bookingCode}&token=`);
      expect(Number.isFinite(Date.parse(emailGuestExpiresAt))).toBe(true);

      // DB must never store raw checkout or emailed tokens
      const storedBookingRow = await db<{ guest_manage_token_hash: string | null }>('bookings')
        .select('guest_manage_token_hash')
        .where('id', booking.id)
        .first();
      expect(storedBookingRow?.guest_manage_token_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(storedBookingRow?.guest_manage_token_hash).not.toBe(checkoutGuestToken);
      expect(storedBookingRow?.guest_manage_token_hash).not.toBe(emailGuestToken);

      // Duplicate webhook delivery returns duplicate and sends no second notification
      const dupWhRes = await sendSignedPaymentWebhook(app, {
        eventId: TEST_IDS.webhookEventSuccess,
        transactionId: TEST_IDS.paymentId,
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        amountVnd: booking.totalAmountVnd,
      });
      expect(dupWhRes.status).toBe(200);
      expect(dupWhRes.body.status).toBe('duplicate');
      expect(sentNotifications.length).toBe(notifCountBefore + 1);

      // Public lookup with bookingCode alone masks PII, sets canManage: false, and hides QR codes
      const publicLookupRes = await request(app)
        .post('/api/v1/bookings/lookup')
        .send({ bookingCode: booking.bookingCode });
      expect(publicLookupRes.status).toBe(200);
      expect(publicLookupRes.body.canManage).toBe(false);
      expect(publicLookupRes.body.maskedCustomerEmail).toBe('gu***@example.com');
      expect(
        publicLookupRes.body.seats.every(
          (s: { ticketQrCode: string | null }) => s.ticketQrCode === null,
        ),
      ).toBe(true);

      // Checkout session token remains compatible and returns canManage: true + opaque QR codes
      const checkoutLookupRes = await request(app)
        .post('/api/v1/bookings/lookup')
        .send({ bookingCode: booking.bookingCode, guestManageToken: checkoutGuestToken });
      expect(checkoutLookupRes.status).toBe(200);
      expect(checkoutLookupRes.body.canManage).toBe(true);
      expect(
        checkoutLookupRes.body.seats.map((s: { ticketQrCode: string | null }) => s.ticketQrCode),
      ).toEqual(emailQrCodes);

      // Emailed manage token also works for lookup and returns identical opaque QR codes
      const emailLookupRes = await request(app)
        .post('/api/v1/bookings/lookup')
        .send({ bookingCode: booking.bookingCode, guestManageToken: emailGuestToken });
      expect(emailLookupRes.status).toBe(200);
      expect(emailLookupRes.body.canManage).toBe(true);
      expect(
        emailLookupRes.body.seats.map((s: { ticketQrCode: string | null }) => s.ticketQrCode),
      ).toEqual(emailQrCodes);

      // Invalid token fails with 404 on lookup and cancel; cancel without token fails with 404
      const wrongTokenLookup = await request(app).post('/api/v1/bookings/lookup').send({
        bookingCode: booking.bookingCode,
        guestManageToken: 'gst_wrong_invalid_token_12345',
      });
      expect(wrongTokenLookup.status).toBe(404);

      const noTokenCancel = await request(app)
        .post(`/api/v1/bookings/${booking.bookingCode}/cancel`)
        .send({ reason: 'Unauthorized attempt' });
      expect(noTokenCancel.status).toBe(404);

      const wrongTokenCancel = await request(app)
        .post(`/api/v1/bookings/${booking.bookingCode}/cancel`)
        .send({ guestManageToken: 'gst_wrong_invalid_token_12345' });
      expect(wrongTokenCancel.status).toBe(404);

      // Customer anti-IDOR check on guest booking returns 404
      const idorRes = await request(app)
        .get(`/api/v1/bookings/${booking.bookingCode}`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(idorRes.status).toBe(404);

      // Guest cancel with valid emailed token cancels booking, clears QR from API responses, and releases seats
      const cancelRes = await request(app)
        .post(`/api/v1/bookings/${booking.bookingCode}/cancel`)
        .send({ guestManageToken: emailGuestToken, reason: 'Plans changed' });
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.status).toBe('cancelled');
      expect(
        cancelRes.body.seats.every((s: { ticketQrCode: string | null }) => s.ticketQrCode === null),
      ).toBe(true);

      // Subsequent lookup with valid token still hides QR on cancelled booking
      const afterCancelLookup = await request(app)
        .post('/api/v1/bookings/lookup')
        .send({ bookingCode: booking.bookingCode, guestManageToken: emailGuestToken });
      expect(afterCancelLookup.status).toBe(200);
      expect(afterCancelLookup.body.status).toBe('cancelled');
      expect(
        afterCancelLookup.body.seats.every(
          (s: { ticketQrCode: string | null }) => s.ticketQrCode === null,
        ),
      ).toBe(true);

      // Previously issued opaque QR code is still rejected at check-in with 409 TICKET_CANCELLED
      currentBookingClock = new Date('2027-07-15T12:15:00.000Z');
      const cancelledCheckInRes = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ showtimeId: TEST_IDS.showtime, ticketQrCode: emailQrCodes[0] });
      expect(cancelledCheckInRes.status).toBe(409);
      expect(cancelledCheckInRes.body.error.code).toBe('TICKET_CANCELLED');

      // Released seat A1 can now be held by a customer, and another customer cannot read it (404)
      const reHoldRes = await request(app)
        .post('/api/v1/seat-holds')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ showtimeId: TEST_IDS.showtime, seatIds: [seatA1] });
      expect(reHoldRes.status).toBe(200);

      const custCreateRes = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          showtimeId: TEST_IDS.showtime,
          holdToken: reHoldRes.body.holdToken,
          customerName: 'Customer User',
          customerEmail: 'customer@cinema.local',
          customerPhone: '0909876543',
        });
      expect(custCreateRes.status).toBe(201);
      expect(custCreateRes.body.guestManageToken).toBeNull();
      const custBooking = custCreateRes.body.booking;

      const otherUserRead = await request(app)
        .get(`/api/v1/bookings/${custBooking.bookingCode}`)
        .set('Authorization', `Bearer ${otherCustomerToken}`);
      expect(otherUserRead.status).toBe(404);

      // Confirm member booking via webhook and verify no guest manage token/url is emailed
      const memberWhRes = await sendSignedPaymentWebhook(app, {
        eventId: TEST_IDS.webhookEventMember,
        transactionId: TEST_IDS.paymentId,
        bookingId: custBooking.id,
        bookingCode: custBooking.bookingCode,
        amountVnd: custBooking.totalAmountVnd,
      });
      expect(memberWhRes.status).toBe(200);
      const memberEmail = sentNotifications[sentNotifications.length - 1]!;
      expect(memberEmail.bookingCode).toBe(custBooking.bookingCode);
      expect(memberEmail.payload).not.toHaveProperty('guestManageToken');
      expect(memberEmail.payload).not.toHaveProperty('guestManageUrl');
      expect(memberEmail.payload).not.toHaveProperty('guestManageExpiresAt');

      // Member booking public lookup hides QR and rejects any guest manage token
      const memberLookupPublic = await request(app)
        .post('/api/v1/bookings/lookup')
        .send({ bookingCode: custBooking.bookingCode });
      expect(memberLookupPublic.status).toBe(200);
      expect(memberLookupPublic.body.canManage).toBe(false);
      expect(memberLookupPublic.body.seats[0].ticketQrCode).toBeNull();

      const memberLookupWithToken = await request(app)
        .post('/api/v1/bookings/lookup')
        .send({ bookingCode: custBooking.bookingCode, guestManageToken: emailGuestToken });
      expect(memberLookupWithToken.status).toBe(404);

      // No raw checkout or emailed guest token may appear in structured Pino logs
      const allLogs = logChunks.join('');
      expect(allLogs).not.toContain(checkoutGuestToken);
      expect(allLogs).not.toContain(emailGuestToken);
    });

    it('rejects cross-booking token replay, expired email tokens, and enforces cancel cutoff & checked-in lock', async () => {
      currentBookingClock = new Date('2027-07-10T10:00:00.000Z');
      const seatB1 = seatIdsByCode.get('B1')!;
      const seatB2 = seatIdsByCode.get('B2')!;

      const holdB1 = await request(app)
        .post('/api/v1/seat-holds')
        .send({ showtimeId: TEST_IDS.showtime, seatIds: [seatB1] });
      const holdB2 = await request(app)
        .post('/api/v1/seat-holds')
        .send({ showtimeId: TEST_IDS.showtime, seatIds: [seatB2] });
      expect(holdB1.status).toBe(200);
      expect(holdB2.status).toBe(200);

      const createB1 = await request(app).post('/api/v1/bookings').send({
        showtimeId: TEST_IDS.showtime,
        holdToken: holdB1.body.holdToken,
        customerName: 'Guest One',
        customerEmail: 'guest1@example.com',
        customerPhone: '0901112222',
      });
      const createB2 = await request(app).post('/api/v1/bookings').send({
        showtimeId: TEST_IDS.showtime,
        holdToken: holdB2.body.holdToken,
        customerName: 'Guest Two',
        customerEmail: 'guest2@example.com',
        customerPhone: '0903334444',
      });
      expect(createB1.status).toBe(201);
      expect(createB2.status).toBe(201);

      const whB1 = await sendSignedPaymentWebhook(app, {
        eventId: TEST_IDS.webhookEventGuestB,
        transactionId: TEST_IDS.paymentId,
        bookingId: createB1.body.booking.id,
        bookingCode: createB1.body.booking.bookingCode,
        amountVnd: createB1.body.booking.totalAmountVnd,
      });
      expect(whB1.status).toBe(200);
      const emailB1 = sentNotifications[sentNotifications.length - 1]!;
      const tokenB1 = emailB1.payload.guestManageToken as string;
      const qrB1 = (emailB1.payload.ticketQrCodes as string[])[0]!;

      const whB2 = await sendSignedPaymentWebhook(app, {
        eventId: TEST_IDS.webhookEventPolicy,
        transactionId: TEST_IDS.paymentId,
        bookingId: createB2.body.booking.id,
        bookingCode: createB2.body.booking.bookingCode,
        amountVnd: createB2.body.booking.totalAmountVnd,
      });
      expect(whB2.status).toBe(200);

      // Cross-booking replay rejected
      const replayLookup = await request(app)
        .post('/api/v1/bookings/lookup')
        .send({ bookingCode: createB2.body.booking.bookingCode, guestManageToken: tokenB1 });
      expect(replayLookup.status).toBe(404);

      const replayCancel = await request(app)
        .post(`/api/v1/bookings/${createB2.body.booking.bookingCode}/cancel`)
        .send({ guestManageToken: tokenB1 });
      expect(replayCancel.status).toBe(404);

      // Within 2h cancellation cutoff -> 409 CANCELLATION_CUTOFF_PASSED
      currentBookingClock = new Date('2027-07-15T11:30:00.000Z');
      const cutoffCancel = await request(app)
        .post(`/api/v1/bookings/${createB1.body.booking.bookingCode}/cancel`)
        .send({ guestManageToken: tokenB1 });
      expect(cutoffCancel.status).toBe(409);
      expect(cutoffCancel.body.error.code).toBe('CANCELLATION_CUTOFF_PASSED');

      // Check in B1 using opaque QR code -> 200; subsequent cancel -> 409 TICKET_ALREADY_CHECKED_IN
      currentBookingClock = new Date('2027-07-15T12:15:00.000Z');
      const checkInRes = await request(app)
        .post('/api/v1/tickets/check-in')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ showtimeId: TEST_IDS.showtime, ticketQrCode: qrB1 });
      expect(checkInRes.status).toBe(200);

      const checkedInCancel = await request(app)
        .post(`/api/v1/bookings/${createB1.body.booking.bookingCode}/cancel`)
        .send({ guestManageToken: tokenB1 });
      expect(checkedInCancel.status).toBe(409);
      expect(checkedInCancel.body.error.code).toBe('TICKET_ALREADY_CHECKED_IN');

      // Expired email token after showtime end + 24h grace -> 404
      currentBookingClock = new Date('2027-07-17T00:00:00.000Z');
      const expiredLookup = await request(app)
        .post('/api/v1/bookings/lookup')
        .send({ bookingCode: createB1.body.booking.bookingCode, guestManageToken: tokenB1 });
      expect(expiredLookup.status).toBe(404);

      const expiredCancel = await request(app)
        .post(`/api/v1/bookings/${createB1.body.booking.bookingCode}/cancel`)
        .send({ guestManageToken: tokenB1 });
      expect(expiredCancel.status).toBe(404);
    });

    it('returns consistent showtime summary across list, detail, and lookup with RBAC/scoping and pagination [S3-16]', async () => {
      currentBookingClock = new Date('2027-07-10T02:01:00.000Z');
      const seatC1 = seatIdsByCode.get('C1')!;
      const tanPhuC1 = tanPhuSeatIdsByCode.get('C1')!;

      const holdLdh = await request(app)
        .post('/api/v1/seat-holds')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ showtimeId: TEST_IDS.showtime, seatIds: [seatC1] });
      expect(holdLdh.status).toBe(200);

      const createLdh = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          showtimeId: TEST_IDS.showtime,
          holdToken: holdLdh.body.holdToken,
          customerName: 'Customer One',
          customerEmail: 'customer@cinema.local',
          customerPhone: '0901234567',
        });
      expect(createLdh.status).toBe(201);
      const ldhBooking = createLdh.body.booking;
      await db('bookings')
        .where('id', ldhBooking.id)
        .update({ created_at: '2027-07-10T02:01:00.000Z' });

      const holdTp = await request(app)
        .post('/api/v1/seat-holds')
        .set('Authorization', `Bearer ${otherCustomerToken}`)
        .send({ showtimeId: TEST_IDS.showtimeTanPhu, seatIds: [tanPhuC1] });
      expect(holdTp.status).toBe(200);

      const createTp = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${otherCustomerToken}`)
        .send({
          showtimeId: TEST_IDS.showtimeTanPhu,
          holdToken: holdTp.body.holdToken,
          customerName: 'Customer Two',
          customerEmail: 'other@cinema.local',
          customerPhone: '0907654321',
        });
      expect(createTp.status).toBe(201);
      const tpBooking = createTp.body.booking;

      // Customer sees only own bookings with embedded showtime.startsAt (19:30+07:00 = 12:30Z), never createdAt (09:01+07:00 = 02:01Z)
      const custListRes = await request(app)
        .get(`/api/v1/bookings?bookingCode=${ldhBooking.bookingCode}`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(custListRes.status).toBe(200);
      expect(custListRes.body.data).toHaveLength(1);
      const listedLdh = custListRes.body.data[0];
      expect(listedLdh.createdAt).toBe('2027-07-10T02:01:00.000Z');
      expect(listedLdh.showtime).toMatchObject({
        id: TEST_IDS.showtime,
        movieId: SEED_IDS.movies.hanhTrinhNganHa,
        cinemaId: SEED_IDS.cinemas.langDaiHoc,
        screenId: SEED_IDS.screens.langDaiHocRoom1,
        format: '2D',
        startsAt: '2027-07-15T12:30:00.000Z',
        endsAt: '2027-07-15T15:00:00.000Z',
      });
      expect(listedLdh.showtime.movieTitle).toBeTruthy();
      expect(listedLdh.showtime.cinemaName).toBeTruthy();
      expect(listedLdh.showtime.screenName).toBeTruthy();

      const custDetailRes = await request(app)
        .get(`/api/v1/bookings/${ldhBooking.bookingCode}`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(custDetailRes.status).toBe(200);
      expect(custDetailRes.body.showtime).toEqual(listedLdh.showtime);

      // Other customer cannot list or read Customer One's booking
      const otherListRes = await request(app)
        .get(`/api/v1/bookings?bookingCode=${ldhBooking.bookingCode}`)
        .set('Authorization', `Bearer ${otherCustomerToken}`);
      expect(otherListRes.status).toBe(200);
      expect(otherListRes.body.data).toHaveLength(0);

      const otherDetailRes = await request(app)
        .get(`/api/v1/bookings/${ldhBooking.bookingCode}`)
        .set('Authorization', `Bearer ${otherCustomerToken}`);
      expect(otherDetailRes.status).toBe(404);

      // Staff assigned to Lang Dai Hoc is restricted to own bookings only (cannot list or read customer bookings)
      const staffListRes = await request(app)
        .get(`/api/v1/bookings?bookingCode=${ldhBooking.bookingCode}`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(staffListRes.status).toBe(200);
      expect(staffListRes.body.data).toHaveLength(0);

      const staffDetailRes = await request(app)
        .get(`/api/v1/bookings/${ldhBooking.bookingCode}`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(staffDetailRes.status).toBe(404);

      // Manager scoped to Lang Dai Hoc sees only own cinema bookings and gets 403 for Tan Phu
      const managerCrossCinema = await request(app)
        .get(`/api/v1/bookings?cinemaId=${SEED_IDS.cinemas.tanPhu}`)
        .set('Authorization', `Bearer ${managerLangDaiHocToken}`);
      expect(managerCrossCinema.status).toBe(403);

      const managerTpFilter = await request(app)
        .get(`/api/v1/bookings?bookingCode=${tpBooking.bookingCode}`)
        .set('Authorization', `Bearer ${managerLangDaiHocToken}`);
      expect(managerTpFilter.status).toBe(200);
      expect(managerTpFilter.body.data).toHaveLength(0);

      const managerLdhList = await request(app)
        .get(`/api/v1/bookings?bookingCode=${ldhBooking.bookingCode}`)
        .set('Authorization', `Bearer ${managerLangDaiHocToken}`);
      expect(managerLdhList.status).toBe(200);
      expect(managerLdhList.body.data).toHaveLength(1);
      expect(managerLdhList.body.data[0].showtime).toEqual(listedLdh.showtime);

      // Admin sees bookings across both cinemas with pageSize=1 pagination and showtime summary
      const adminPage1 = await request(app)
        .get('/api/v1/bookings?page=1&pageSize=1&status=pending_payment')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminPage1.status).toBe(200);
      expect(adminPage1.body.data).toHaveLength(1);
      expect(adminPage1.body.pagination.totalItems).toBeGreaterThanOrEqual(2);
      expect(adminPage1.body.data[0].showtime.movieTitle).toBeTruthy();

      const adminTpFilter = await request(app)
        .get(
          `/api/v1/bookings?showtimeId=${TEST_IDS.showtimeTanPhu}&bookingCode=${tpBooking.bookingCode}`,
        )
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminTpFilter.status).toBe(200);
      expect(adminTpFilter.body.data).toHaveLength(1);
      expect(adminTpFilter.body.data[0].showtime).toMatchObject({
        id: TEST_IDS.showtimeTanPhu,
        movieId: SEED_IDS.movies.meMin,
        cinemaId: SEED_IDS.cinemas.tanPhu,
        screenId: SEED_IDS.screens.tanPhuRoom1,
        format: '2D',
        startsAt: '2027-07-16T13:00:00.000Z',
        endsAt: '2027-07-16T15:15:00.000Z',
      });

      // Public lookup includes showtime summary while masking PII and hiding QR
      const lookupRes = await request(app)
        .post('/api/v1/bookings/lookup')
        .send({ bookingCode: ldhBooking.bookingCode });
      expect(lookupRes.status).toBe(200);
      expect(lookupRes.body.showtime).toEqual(listedLdh.showtime);
      expect(lookupRes.body.canManage).toBe(false);
      expect(lookupRes.body.seats[0].ticketQrCode).toBeNull();
    });

    it('lazily and proactively expires abandoned pending_payment bookings, releases seats, and ignores late payment webhooks', async () => {
      currentBookingClock = new Date('2027-07-10T10:00:00.000Z');
      const seatD1 = seatIdsByCode.get('D1')!;
      const seatD2 = seatIdsByCode.get('E1')!;
      const lateWebhookEventId = 'cccccccc-cccc-4ccc-8ccc-cccccccccc99';

      await db('processed_webhook_events').where('event_id', lateWebhookEventId).del();

      try {
        // 1. Lazy expiration on GET /bookings/:code and POST /bookings/lookup
        const hold1 = await request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({ showtimeId: TEST_IDS.showtime, seatIds: [seatD1] });
        expect(hold1.status).toBe(200);

        const create1 = await request(app)
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({
            showtimeId: TEST_IDS.showtime,
            holdToken: hold1.body.holdToken,
            customerName: 'Lazy Expire User',
            customerEmail: 'lazy@example.com',
            customerPhone: '0904444555',
          });
        expect(create1.status).toBe(201);
        const booking1 = create1.body.booking;

        await db('bookings')
          .where('id', booking1.id)
          .update({
            payment_expires_at: new Date(currentBookingClock.getTime() - 60_000).toISOString(),
          });

        const lookup1 = await request(app)
          .post('/api/v1/bookings/lookup')
          .send({ bookingCode: booking1.bookingCode });
        expect(lookup1.status).toBe(200);
        expect(lookup1.body.status).toBe('expired');
        expect(lookup1.body.seats[0].status).toBe('expired');

        const detail1 = await request(app)
          .get(`/api/v1/bookings/${booking1.bookingCode}`)
          .set('Authorization', `Bearer ${customerToken}`);
        expect(detail1.status).toBe(200);
        expect(detail1.body.status).toBe('expired');
        expect(detail1.body.seats[0].status).toBe('expired');

        // 2. Sweep expiration releases seat for another customer & late webhook is noop
        const hold2 = await request(app)
          .post('/api/v1/seat-holds')
          .send({ showtimeId: TEST_IDS.showtime, seatIds: [seatD2] });
        expect(hold2.status).toBe(200);

        const create2 = await request(app).post('/api/v1/bookings').send({
          showtimeId: TEST_IDS.showtime,
          holdToken: hold2.body.holdToken,
          customerName: 'Abandoned Guest',
          customerEmail: 'abandoned@example.com',
          customerPhone: '0906666777',
        });
        expect(create2.status).toBe(201);
        const booking2 = create2.body.booking;

        await db('bookings')
          .where('id', booking2.id)
          .update({
            payment_expires_at: new Date(currentBookingClock.getTime() - 60_000).toISOString(),
          });

        const sweepResult = await expireOverduePendingBookings(db, {
          now: currentBookingClock,
          showtimeId: TEST_IDS.showtime,
        });
        expect(sweepResult.expiredBookings).toBeGreaterThanOrEqual(1);
        expect(sweepResult.releasedSeats).toBeGreaterThanOrEqual(1);

        const expired2 = await db<{ status: string }>('bookings')
          .select('status')
          .where('id', booking2.id)
          .first();
        expect(expired2?.status).toBe('expired');

        // Seat D2 can be held and booked again without hitting uq_booking_seats_active
        const reHold2 = await request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${otherCustomerToken}`)
          .send({ showtimeId: TEST_IDS.showtime, seatIds: [seatD2] });
        expect(reHold2.status).toBe(200);

        const reCreate2 = await request(app)
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${otherCustomerToken}`)
          .send({
            showtimeId: TEST_IDS.showtime,
            holdToken: reHold2.body.holdToken,
            customerName: 'New Customer',
            customerEmail: 'new@example.com',
            customerPhone: '0908888999',
          });
        expect(reCreate2.status).toBe(201);
        expect(reCreate2.body.booking.status).toBe('pending_payment');

        // Late payment.succeeded webhook for expired booking2 must be a noop
        const notifBefore = sentNotifications.length;
        const lateWh = await sendSignedPaymentWebhook(app, {
          eventId: lateWebhookEventId,
          transactionId: TEST_IDS.paymentId,
          bookingId: booking2.id,
          bookingCode: booking2.bookingCode,
          amountVnd: booking2.totalAmountVnd,
        });
        expect(lateWh.status).toBe(200);
        expect(lateWh.body.status).toBe('processed');
        expect(sentNotifications.length).toBe(notifBefore);

        const afterLateWh = await db<{ status: string }>('bookings')
          .select('status')
          .where('id', booking2.id)
          .first();
        expect(afterLateWh?.status).toBe('expired');
      } finally {
        await db('processed_webhook_events').where('event_id', lateWebhookEventId).del();
      }
    });

    it('blocks bypassing maxActiveSeatsPerUser/contact cap via pending_payment bookings', async () => {
      currentBookingClock = new Date('2027-07-10T10:00:00.000Z');
      const userSeatCodes = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'];
      const userSeatIds = userSeatCodes.map((code) => seatIdsByCode.get(code)!);
      const userExtraSeatId = seatIdsByCode.get('A9')!;
      const guestSeatCodes = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8'];
      const guestSeatIds = guestSeatCodes.map((code) => seatIdsByCode.get(code)!);
      const guestExtraSeatId = seatIdsByCode.get('B9')!;
      const createdBookingIds: string[] = [];
      const createdHoldTokens: string[] = [];

      // Clear prior test bookings for customerToken so the cap starts cleanly at 0.
      await db('bookings')
        .where('showtime_id', TEST_IDS.showtime)
        .andWhere('status', 'pending_payment')
        .andWhere('user_id', SEED_IDS.users.customer)
        .update({ status: 'expired' });
      await db('booking_seats')
        .where('showtime_id', TEST_IDS.showtime)
        .andWhere('status', 'pending_payment')
        .whereIn('booking_id', (qb) => {
          qb.select('id')
            .from('bookings')
            .where('showtime_id', TEST_IDS.showtime)
            .andWhere('user_id', SEED_IDS.users.customer);
        })
        .update({ status: 'expired' });
      await db('seat_holds')
        .where('showtime_id', TEST_IDS.showtime)
        .whereIn('seat_id', [...userSeatIds, userExtraSeatId, ...guestSeatIds, guestExtraSeatId])
        .del();
      await db('booking_seats')
        .where('showtime_id', TEST_IDS.showtime)
        .whereIn('seat_id', [...userSeatIds, userExtraSeatId, ...guestSeatIds, guestExtraSeatId])
        .del();

      try {
        // 1. Authenticated user: hold 8 seats -> create pending_payment booking -> 9th seat hold blocked (429)
        const userHold8 = await request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({ showtimeId: TEST_IDS.showtime, seatIds: userSeatIds });
        expect(userHold8.status).toBe(200);
        createdHoldTokens.push(userHold8.body.holdToken);

        const userBooking = await request(app)
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({
            showtimeId: TEST_IDS.showtime,
            holdToken: userHold8.body.holdToken,
            customerName: 'Cap Test User',
            customerEmail: 'cap-user@example.com',
            customerPhone: '0901010101',
          });
        expect(userBooking.status).toBe(201);
        createdBookingIds.push(userBooking.body.booking.id);

        const blockedUserHold = await request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({ showtimeId: TEST_IDS.showtime, seatIds: [userExtraSeatId] });
        expect(blockedUserHold.status).toBe(429);
        expect(blockedUserHold.body.error.code).toBe('SEAT_HOLD_LIMIT_EXCEEDED');

        // Once the pending booking expires, the user can hold the seat again
        await db('bookings')
          .where('id', userBooking.body.booking.id)
          .update({
            payment_expires_at: new Date(currentBookingClock.getTime() - 60_000).toISOString(),
          });

        const allowedUserHold = await request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({ showtimeId: TEST_IDS.showtime, seatIds: [userExtraSeatId] });
        expect(allowedUserHold.status).toBe(200);
        createdHoldTokens.push(allowedUserHold.body.holdToken);

        // 2. Guest repeat loop: hold 8 seats -> create pending_payment booking -> hold 1 more -> booking blocked (429)
        const guestHold8 = await request(app)
          .post('/api/v1/seat-holds')
          .send({ showtimeId: TEST_IDS.showtime, seatIds: guestSeatIds });
        expect(guestHold8.status).toBe(200);
        createdHoldTokens.push(guestHold8.body.holdToken);

        const guestBooking = await request(app).post('/api/v1/bookings').send({
          showtimeId: TEST_IDS.showtime,
          holdToken: guestHold8.body.holdToken,
          customerName: 'Guest Cap Loop',
          customerEmail: 'guest-cap@example.com',
          customerPhone: '0902020202',
        });
        expect(guestBooking.status).toBe(201);
        createdBookingIds.push(guestBooking.body.booking.id);

        const guestHoldExtra = await request(app)
          .post('/api/v1/seat-holds')
          .send({ showtimeId: TEST_IDS.showtime, seatIds: [guestExtraSeatId] });
        expect(guestHoldExtra.status).toBe(200);
        createdHoldTokens.push(guestHoldExtra.body.holdToken);

        const blockedGuestBooking = await request(app).post('/api/v1/bookings').send({
          showtimeId: TEST_IDS.showtime,
          holdToken: guestHoldExtra.body.holdToken,
          customerName: 'Guest Cap Loop',
          customerEmail: 'GUEST-CAP@example.com',
          customerPhone: '0902020202',
        });
        expect(blockedGuestBooking.status).toBe(429);
        expect(blockedGuestBooking.body.error.code).toBe('SEAT_HOLD_LIMIT_EXCEEDED');
      } finally {
        if (createdHoldTokens.length > 0) {
          await db('seat_holds').whereIn('hold_token', createdHoldTokens).del();
        }
        if (createdBookingIds.length > 0) {
          await db('booking_seats').whereIn('booking_id', createdBookingIds).del();
          await db('bookings').whereIn('id', createdBookingIds).del();
        }
      }
    });

    it('clamps payment_expires_at to hold expiry, blocks checked-in refund webhook, and recovers failed ticket emails via outbox', async () => {
      currentBookingClock = new Date('2027-07-10T10:00:00.000Z');
      const seatF1 = seatIdsByCode.get('F1')!;
      const whConfirmId = 'cccccccc-cccc-4ccc-8ccc-cccccccccc91';
      const whRefundId = 'cccccccc-cccc-4ccc-8ccc-cccccccccc92';
      let bookingId: string | null = null;

      await db('processed_webhook_events').whereIn('event_id', [whConfirmId, whRefundId]).del();
      await db('seat_holds')
        .where('showtime_id', TEST_IDS.showtime)
        .andWhere('seat_id', seatF1)
        .del();
      await db('booking_seats')
        .where('showtime_id', TEST_IDS.showtime)
        .andWhere('seat_id', seatF1)
        .del();

      try {
        const holdRes = await request(app)
          .post('/api/v1/seat-holds')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({ showtimeId: TEST_IDS.showtime, seatIds: [seatF1] });
        expect(holdRes.status).toBe(200);
        const holdExpiresMs = Date.parse(holdRes.body.expiresAt);

        const createRes = await request(app)
          .post('/api/v1/bookings')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({
            showtimeId: TEST_IDS.showtime,
            holdToken: holdRes.body.holdToken,
            customerName: 'Outbox And Clamp User',
            customerEmail: 'outbox@example.com',
            customerPhone: '0903030303',
          });
        expect(createRes.status).toBe(201);
        bookingId = createRes.body.booking.id as string;

        // Stub paymentClient returned 2027-07-15T12:30:00.000Z, must be clamped to hold expiry.
        const attachedExpiresMs = Date.parse(createRes.body.booking.paymentExpiresAt);
        expect(attachedExpiresMs).toBeLessThanOrEqual(holdExpiresMs);

        // Simulate Notification failure during payment.succeeded webhook.
        const origSend = notificationClient.sendNotification;
        notificationClient.sendNotification = vi.fn(async () => {
          throw new Error('SMTP temporarily down');
        });
        try {
          const confirmWh = await sendSignedPaymentWebhook(app, {
            eventId: whConfirmId,
            transactionId: TEST_IDS.paymentId,
            bookingId,
            bookingCode: createRes.body.booking.bookingCode,
            amountVnd: createRes.body.booking.totalAmountVnd,
          });
          expect(confirmWh.status).toBe(200);
        } finally {
          notificationClient.sendNotification = origSend;
        }

        const outboxRow = await db('booking_notification_outbox')
          .where('booking_id', bookingId)
          .first();
        expect(outboxRow).toMatchObject({
          status: 'pending',
          attempts: 1,
          last_error: 'SMTP temporarily down',
        });

        // Advance clock past 30s backoff and retry via outbox worker.
        const retrySummary = await retryDueTicketNotifications(db, {
          sendNotification: (payload, opts) =>
            notificationClient.sendNotification(payload as SendNotificationRequest, opts),
          now: new Date(currentBookingClock.getTime() + 60_000),
        });
        expect(retrySummary.sent).toBeGreaterThanOrEqual(1);
        const sentOutboxRow = await db('booking_notification_outbox')
          .where('booking_id', bookingId)
          .first();
        expect(sentOutboxRow?.status).toBe('sent');
        expect(sentOutboxRow?.sent_at).not.toBeNull();

        // Mark seat checked in and verify payment.refunded webhook does not overwrite status.
        await db('booking_seats').where('booking_id', bookingId).update({
          checked_in_at: currentBookingClock.toISOString(),
          checked_in_by: SEED_IDS.users.staffLangDaiHoc,
        });

        const refundWh = await sendSignedPaymentWebhook(app, {
          eventId: whRefundId,
          eventType: 'payment.refunded',
          status: 'refunded',
          transactionId: TEST_IDS.paymentId,
          bookingId,
          bookingCode: createRes.body.booking.bookingCode,
          amountVnd: createRes.body.booking.totalAmountVnd,
        });
        expect(refundWh.status).toBe(200);
        const afterRefund = await db<{ status: string }>('bookings')
          .select('status')
          .where('id', bookingId)
          .first();
        expect(afterRefund?.status).toBe('confirmed');
      } finally {
        await db('processed_webhook_events').whereIn('event_id', [whConfirmId, whRefundId]).del();
        if (bookingId) {
          await db('booking_notification_outbox').where('booking_id', bookingId).del();
          await db('booking_seats').where('booking_id', bookingId).del();
          await db('bookings').where('id', bookingId).del();
        }
      }
    });
  },
);
