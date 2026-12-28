import { describe, expect, it } from 'vitest';
import {
  CreatePaymentSessionRequestSchema,
  CreatePaymentSessionResponseSchema,
  PaymentSessionResponseSchema,
  PaymentWebhookAckResponseSchema,
  PaymentWebhookHeadersSchema,
  PaymentWebhookPayloadSchema,
  RefundPaymentSessionRequestSchema,
  RefundPaymentSessionResponseSchema,
  SendNotificationRequestSchema,
  SendNotificationResponseSchema,
} from '../src/index.js';

const VALID_UUID_1 = '11111111-1111-4111-8111-111111111111';
const VALID_UUID_2 = '22222222-2222-4222-8222-222222222222';
const VALID_UUID_3 = '33333333-3333-4333-8333-333333333333';
const VALID_SIGNATURE = 'a'.repeat(64);
const VALID_CHECKOUT_TOKEN = 'a'.repeat(43);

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

  it('accepts cancelled and refunded payment webhook states', () => {
    const cancelled = PaymentWebhookPayloadSchema.parse({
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
    expect(cancelled.status).toBe('cancelled');

    const refunded = PaymentWebhookPayloadSchema.parse({
      eventId: VALID_UUID_1,
      eventType: 'payment.refunded',
      transactionId: VALID_UUID_2,
      bookingId: VALID_UUID_3,
      bookingCode: 'CNM-8X4K2P9Q',
      amountVnd: 190000,
      currency: 'VND',
      provider: 'mock_gateway',
      status: 'refunded',
      occurredAt: '2026-12-20T12:45:00Z',
      failureReason: 'Customer cancelled booking',
    });
    expect(refunded.eventType).toBe('payment.refunded');
    expect(refunded.status).toBe('refunded');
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

  it('validates CreatePaymentSessionRequest against Payment Service strict contract', () => {
    const valid = CreatePaymentSessionRequestSchema.parse({
      bookingId: VALID_UUID_3,
      bookingCode: 'CNM-8X4K2P9Q',
      amount: 95000,
      currency: 'VND',
      provider: 'mock_gateway',
      expiresAt: '2026-12-20T12:40:00Z',
    });
    expect(valid.amount).toBe(95000);
    expect(valid.expiresAt).toBe('2026-12-20T12:40:00Z');

    const minimal = CreatePaymentSessionRequestSchema.parse({
      bookingId: VALID_UUID_3,
      bookingCode: 'CNM-8X4K2P9Q',
      amount: 95000,
      currency: 'VND',
    });
    expect(minimal.provider).toBeUndefined();

    const zeroAmount = CreatePaymentSessionRequestSchema.safeParse({
      bookingId: VALID_UUID_3,
      bookingCode: 'CNM-8X4K2P9Q',
      amount: 0,
      currency: 'VND',
    });
    expect(zeroAmount.success).toBe(false);

    const legacyFieldsRejected = CreatePaymentSessionRequestSchema.safeParse({
      bookingId: VALID_UUID_3,
      bookingCode: 'CNM-8X4K2P9Q',
      amountVnd: 95000,
      idempotencyKey: 'pay-booking-33333333',
      returnUrl: 'https://cinema.example.com/booking/result',
      expiresAt: '2026-12-20T12:40:00Z',
    });
    expect(legacyFieldsRejected.success).toBe(false);
  });

  it('validates PaymentSessionResponse and CreatePaymentSessionResponse', () => {
    const session = PaymentSessionResponseSchema.parse({
      paymentId: VALID_UUID_2,
      bookingId: VALID_UUID_3,
      bookingCode: 'CNM-8X4K2P9Q',
      amount: 95000,
      currency: 'VND',
      provider: 'mock_gateway',
      status: 'PENDING',
      expiresAt: '2026-12-20T12:40:00Z',
      completedAt: null,
      refundedAt: null,
    });
    expect(session.status).toBe('PENDING');

    const created = CreatePaymentSessionResponseSchema.parse({
      ...session,
      checkoutToken: VALID_CHECKOUT_TOKEN,
    });
    expect(created.checkoutToken).toBe(VALID_CHECKOUT_TOKEN);
  });

  it('validates RefundPaymentSessionRequest and RefundPaymentSessionResponse', () => {
    expect(RefundPaymentSessionRequestSchema.parse({})).toEqual({});
    expect(
      RefundPaymentSessionRequestSchema.parse({ reason: 'Customer requested cancellation' }),
    ).toEqual({
      reason: 'Customer requested cancellation',
    });
    expect(RefundPaymentSessionRequestSchema.safeParse({ unexpected: 'field' }).success).toBe(
      false,
    );

    const refunded = RefundPaymentSessionResponseSchema.parse({
      paymentId: VALID_UUID_2,
      bookingId: VALID_UUID_3,
      bookingCode: 'CNM-8X4K2P9Q',
      amount: 95000,
      currency: 'VND',
      provider: 'mock_gateway',
      status: 'REFUNDED',
      expiresAt: '2026-12-20T12:40:00Z',
      completedAt: '2026-12-20T12:35:00Z',
      refundedAt: '2026-12-20T12:45:00Z',
      webhookDelivered: true,
    });
    expect(refunded.status).toBe('REFUNDED');
    expect(refunded.webhookDelivered).toBe(true);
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
