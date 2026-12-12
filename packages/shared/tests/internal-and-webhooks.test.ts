import { describe, expect, it } from 'vitest';
import {
  CreatePaymentSessionRequestSchema,
  CreatePaymentSessionResponseSchema,
  PaymentWebhookAckResponseSchema,
  PaymentWebhookHeadersSchema,
  PaymentWebhookPayloadSchema,
  SendNotificationRequestSchema,
  SendNotificationResponseSchema,
} from '../src/index.js';

const VALID_UUID_1 = '11111111-1111-4111-8111-111111111111';
const VALID_UUID_2 = '22222222-2222-4222-8222-222222222222';
const VALID_UUID_3 = '33333333-3333-4333-8333-333333333333';
const VALID_SIGNATURE = 'a'.repeat(64);

describe('Internal S2S and Payment Webhook schemas', () => {
  it('accepts valid HMAC webhook headers', () => {
    const result = PaymentWebhookHeadersSchema.safeParse({
      'x-webhook-timestamp': '1796900000',
      'x-webhook-event-id': VALID_UUID_1,
      'x-webhook-signature': VALID_SIGNATURE,
    });
    expect(result.success).toBe(true);
  });

  it('rejects non-numeric webhook timestamp or invalid hex signature length', () => {
    const badTimestamp = PaymentWebhookHeadersSchema.safeParse({
      'x-webhook-timestamp': 'not-a-timestamp',
      'x-webhook-event-id': VALID_UUID_1,
      'x-webhook-signature': VALID_SIGNATURE,
    });
    expect(badTimestamp.success).toBe(false);

    const badSignature = PaymentWebhookHeadersSchema.safeParse({
      'x-webhook-timestamp': '1796900000',
      'x-webhook-event-id': VALID_UUID_1,
      'x-webhook-signature': 'ABCD',
    });
    expect(badSignature.success).toBe(false);
  });

  it('accepts a valid payment.succeeded webhook payload', () => {
    const parsed = PaymentWebhookPayloadSchema.parse({
      eventId: VALID_UUID_1,
      eventType: 'payment.succeeded',
      transactionId: VALID_UUID_2,
      bookingId: VALID_UUID_3,
      bookingCode: 'CNM-8X4K2P9Q',
      amountVnd: 190000,
      currency: 'VND',
      provider: 'mock_gateway',
      status: 'succeeded',
      occurredAt: '2026-12-20T12:30:00Z',
      failureReason: null,
    });
    expect(parsed.currency).toBe('VND');
    expect(parsed.amountVnd).toBe(190000);
  });

  it('accepts the cancelled payment webhook state used by simulated checkout', () => {
    const parsed = PaymentWebhookPayloadSchema.parse({
      eventId: VALID_UUID_1,
      eventType: 'payment.cancelled',
      transactionId: VALID_UUID_2,
      bookingId: VALID_UUID_3,
      bookingCode: 'CNM-8X4K2P9Q',
      amountVnd: 190000,
      currency: 'VND',
      provider: 'mock_gateway',
      status: 'cancelled',
      occurredAt: '2026-12-20T12:30:00Z',
      failureReason: null,
    });
    expect(parsed.status).toBe('cancelled');
  });

  it('rejects non-VND currency or unknown webhook eventType', () => {
    const result = PaymentWebhookPayloadSchema.safeParse({
      eventId: VALID_UUID_1,
      eventType: 'payment.unknown',
      transactionId: VALID_UUID_2,
      bookingId: VALID_UUID_3,
      bookingCode: 'CNM-8X4K2P9Q',
      amountVnd: 190000,
      currency: 'USD',
      provider: 'mock_gateway',
      status: 'succeeded',
      occurredAt: '2026-12-20T12:30:00Z',
    });
    expect(result.success).toBe(false);
  });

  it('validates PaymentWebhookAckResponse for processed and duplicate events', () => {
    expect(
      PaymentWebhookAckResponseSchema.parse({
        received: true,
        eventId: VALID_UUID_1,
        status: 'processed',
      }).status,
    ).toBe('processed');

    expect(
      PaymentWebhookAckResponseSchema.safeParse({
        received: false,
        eventId: VALID_UUID_1,
        status: 'duplicate',
      }).success,
    ).toBe(false);
  });

  it('requires positive amountVnd and defaults provider on CreatePaymentSessionRequest', () => {
    const valid = CreatePaymentSessionRequestSchema.parse({
      bookingId: VALID_UUID_3,
      bookingCode: 'CNM-8X4K2P9Q',
      amountVnd: 95000,
      idempotencyKey: 'pay-booking-33333333',
      returnUrl: 'https://cinema.example.com/booking/result',
      expiresAt: '2026-12-20T12:40:00Z',
    });
    expect(valid.provider).toBe('mock_gateway');

    const zeroAmount = CreatePaymentSessionRequestSchema.safeParse({
      bookingId: VALID_UUID_3,
      bookingCode: 'CNM-8X4K2P9Q',
      amountVnd: 0,
      idempotencyKey: 'pay-booking-33333333',
      returnUrl: 'https://cinema.example.com/booking/result',
      expiresAt: '2026-12-20T12:40:00Z',
    });
    expect(zeroAmount.success).toBe(false);
  });

  it('validates CreatePaymentSessionResponse', () => {
    const parsed = CreatePaymentSessionResponseSchema.parse({
      transactionId: VALID_UUID_2,
      bookingId: VALID_UUID_3,
      status: 'pending',
      paymentUrl: 'https://payment.example.com/checkout/tx-1',
      expiresAt: '2026-12-20T12:40:00Z',
    });
    expect(parsed.status).toBe('pending');
  });

  it('validates SendNotificationRequest and SendNotificationResponse', () => {
    const req = SendNotificationRequestSchema.parse({
      type: 'booking_ticket',
      recipientEmail: 'guest@example.com',
      recipientName: 'Nguyen Van A',
      bookingCode: 'CNM-8X4K2P9Q',
      payload: { movieTitle: 'Hanh Trinh Ngan Ha', seats: ['E5', 'E6'] },
    });
    expect(req.type).toBe('booking_ticket');

    const res = SendNotificationResponseSchema.parse({
      notificationId: VALID_UUID_1,
      status: 'sent',
    });
    expect(res.status).toBe('sent');
  });
});
