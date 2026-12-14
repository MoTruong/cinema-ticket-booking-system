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

const hasTestDatabase = Boolean(process.env.API_TEST_DATABASE_URL?.trim());

const TEST_SECRET = '0123456789abcdef0123456789abcdef-cinema-secret';
const WEBHOOK_SECRET = 'fedcba9876543210fedcba9876543210';

const TEST_IDS = {
  showtime: 'cccccccc-cccc-4ccc-8ccc-cccccccccc01',
  paymentId: 'cccccccc-cccc-4ccc-8ccc-cccccccccc02',
  webhookEventSuccess: 'cccccccc-cccc-4ccc-8ccc-cccccccccc03',
} as const;

describe.skipIf(!hasTestDatabase)(
  'Bookings, Guest Lookup, Cancellation & Payment Webhook (PostgreSQL 17 integration)',
  () => {
    let db: Knex;
    let app: Express;
    let authConfig: AuthConfig;
    let customerToken: string;
    let otherCustomerToken: string;
    let seatIdsByCode: Map<string, string>;
    let notificationClient: NotificationClient;

    beforeAll(async () => {
      if (!process.env.SEED_DEMO_PASSWORD) {
        process.env.SEED_DEMO_PASSWORD = 'TestDemoPassword123!';
      }

      db = createDbClient('test');
      await db.migrate.latest();
      await db.seed.run();

      await db('processed_webhook_events').where('event_id', TEST_IDS.webhookEventSuccess).del();
      await db('seat_holds').where('showtime_id', TEST_IDS.showtime).del();
      await db('bookings').where('showtime_id', TEST_IDS.showtime).del();
      await db('showtimes').where('id', TEST_IDS.showtime).del();

      const seatRows = await db<{ id: string; seat_code: string }>('seats')
        .select('id', 'seat_code')
        .where('screen_id', SEED_IDS.screens.langDaiHocRoom1);
      seatIdsByCode = new Map(seatRows.map((row) => [row.seat_code, row.id]));

      await db('showtimes').insert({
        id: TEST_IDS.showtime,
        movie_id: SEED_IDS.movies.hanhTrinhNganHa,
        cinema_id: SEED_IDS.cinemas.langDaiHoc,
        screen_id: SEED_IDS.screens.langDaiHocRoom1,
        format: '2D',
        starts_at: '2027-07-15T19:30:00+07:00',
        ends_at: '2027-07-15T22:00:00+07:00',
        status: 'on_sale',
        created_by: SEED_IDS.users.managerLangDaiHoc,
      });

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

      const paymentClient: PaymentClient = {
        createSession: vi.fn(async () => ({
          paymentId: TEST_IDS.paymentId,
          status: 'PENDING',
          expiresAt: '2027-07-15T12:10:00.000Z',
          checkoutToken: 'chk_0123456789abcdef0123456789abcdef',
          paymentUrl: `http://localhost:3001/payments/sessions/${TEST_IDS.paymentId}/checkout`,
        })),
      };

      notificationClient = {
        sendNotification: vi.fn(async () => ({
          notificationId: 'dddddddd-dddd-4ddd-8ddd-dddddddddd01',
          status: 'sent' as const,
        })),
      };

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
        await db('processed_webhook_events').where('event_id', TEST_IDS.webhookEventSuccess).del();
        await db('seat_holds').where('showtime_id', TEST_IDS.showtime).del();
        await db('bookings').where('showtime_id', TEST_IDS.showtime).del();
        await db('showtimes').where('id', TEST_IDS.showtime).del();
        await db.destroy();
      }
    });

    it('runs end-to-end DB flow: hold -> booking -> webhook confirm & dedupe -> masked lookup -> anti-IDOR -> cancel & seat release', async () => {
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
      const guestManageToken = createRes.body.guestManageToken as string;
      expect(booking.status).toBe('pending_payment');
      expect(booking.seats).toHaveLength(2);
      expect(booking.concessions).toHaveLength(1);
      expect(guestManageToken).toMatch(/^gst_/);

      // Hold has been consumed and seats cannot be held by someone else
      const conflictHoldRes = await request(app)
        .post('/api/v1/seat-holds')
        .send({ showtimeId: TEST_IDS.showtime, seatIds: [seatA1] });
      expect(conflictHoldRes.status).toBe(409);

      // Sign and send payment.succeeded webhook
      const timestamp = Math.floor(Date.now() / 1000);
      const rawBody = Buffer.from(
        JSON.stringify({
          eventId: TEST_IDS.webhookEventSuccess,
          eventType: 'payment.succeeded',
          transactionId: TEST_IDS.paymentId,
          bookingId: booking.id,
          bookingCode: booking.bookingCode,
          amountVnd: booking.totalAmountVnd,
          currency: 'VND',
          provider: 'mock_gateway',
          status: 'succeeded',
          occurredAt: new Date().toISOString(),
          failureReason: null,
        }),
        'utf8',
      );
      const signature = signPaymentWebhook(
        { timestamp, eventId: TEST_IDS.webhookEventSuccess, rawBody },
        WEBHOOK_SECRET,
      );

      const whRes = await request(app)
        .post('/api/v1/internal/webhooks/payment')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Timestamp', String(timestamp))
        .set('X-Webhook-Event-Id', TEST_IDS.webhookEventSuccess)
        .set('X-Webhook-Signature', signature)
        .send(rawBody.toString('utf8'));
      expect(whRes.status).toBe(200);
      expect(whRes.body.status).toBe('processed');

      // Duplicate webhook delivery returns duplicate
      const dupWhRes = await request(app)
        .post('/api/v1/internal/webhooks/payment')
        .set('Content-Type', 'application/json')
        .set('X-Webhook-Timestamp', String(timestamp))
        .set('X-Webhook-Event-Id', TEST_IDS.webhookEventSuccess)
        .set('X-Webhook-Signature', signature)
        .send(rawBody.toString('utf8'));
      expect(dupWhRes.status).toBe(200);
      expect(dupWhRes.body.status).toBe('duplicate');

      // Guest lookup masks PII and shows QR codes
      const lookupRes = await request(app)
        .post('/api/v1/bookings/lookup')
        .send({ bookingCode: booking.bookingCode, guestManageToken });
      expect(lookupRes.status).toBe(200);
      expect(lookupRes.body.status).toBe('confirmed');
      expect(lookupRes.body.maskedCustomerEmail).toBe('gu***@example.com');
      expect(
        lookupRes.body.seats.every((s: { ticketQrCode: string | null }) => Boolean(s.ticketQrCode)),
      ).toBe(true);

      // Customer anti-IDOR check on guest booking returns 404
      const idorRes = await request(app)
        .get(`/api/v1/bookings/${booking.bookingCode}`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(idorRes.status).toBe(404);

      // Guest cancel with valid token cancels booking and releases seats
      const cancelRes = await request(app)
        .post(`/api/v1/bookings/${booking.bookingCode}/cancel`)
        .send({ guestManageToken, reason: 'Plans changed' });
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.status).toBe('cancelled');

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
      const custCode = custCreateRes.body.booking.bookingCode as string;

      const otherUserRead = await request(app)
        .get(`/api/v1/bookings/${custCode}`)
        .set('Authorization', `Bearer ${otherCustomerToken}`);
      expect(otherUserRead.status).toBe(404);
    });
  },
);
