import { z } from '../zod.js';
import {
  BookingCodeSchema,
  EmailSchema,
  IsoDateTimeSchema,
  NotificationTypeSchema,
  PaymentProviderSchema,
  PaymentStatusSchema,
  UrlSchema,
  UuidSchema,
  VndAmountSchema,
  WebhookEventTypeSchema,
} from './common.js';

export const PaymentWebhookHeadersSchema = z.object({
  'x-webhook-timestamp': z
    .string()
    .trim()
    .regex(/^\d{1,15}$/, 'Webhook timestamp must be Unix epoch seconds')
    .openapi({
      description: 'Unix epoch timestamp in seconds (must be within +/- 300s)',
      example: '1796900000',
    }),
  'x-webhook-event-id': UuidSchema.openapi({
    description: 'Unique UUID event identifier used for replay protection',
  }),
  'x-webhook-signature': z
    .string()
    .trim()
    .regex(/^[0-9a-f]{64}$/, 'Webhook signature must be a 64-character lowercase hex HMAC-SHA256')
    .openapi({
      description: 'HMAC-SHA256 hex digest over "v1.<timestamp>.<eventId>.<rawBody>"',
      example: 'a3f4b1c2d3e4f5061728394a5b6c7d8e9f0a1b2c3d4e5f60718293a4b5c6d7e8',
    }),
});

export const PaymentWebhookPayloadSchema = z
  .object({
    eventId: UuidSchema,
    eventType: WebhookEventTypeSchema,
    transactionId: UuidSchema,
    bookingId: UuidSchema,
    bookingCode: BookingCodeSchema,
    amountVnd: VndAmountSchema,
    currency: z.literal('VND').openapi({ example: 'VND' }),
    provider: PaymentProviderSchema,
    status: PaymentStatusSchema,
    occurredAt: IsoDateTimeSchema,
    failureReason: z.string().trim().max(255).nullable().optional().openapi({ example: null }),
  })
  .openapi('PaymentWebhookPayload');

export const PaymentWebhookAckResponseSchema = z
  .object({
    received: z.literal(true).openapi({ example: true }),
    eventId: UuidSchema,
    status: z.enum(['processed', 'duplicate']).openapi({ example: 'processed' }),
  })
  .openapi('PaymentWebhookAckResponse');

export const CreatePaymentSessionRequestSchema = z
  .object({
    bookingId: UuidSchema,
    bookingCode: BookingCodeSchema,
    amountVnd: VndAmountSchema.refine((amount) => amount > 0, {
      message: 'amountVnd must be positive',
    }),
    provider: PaymentProviderSchema.default('mock_gateway'),
    idempotencyKey: z.string().trim().min(8).max(128).openapi({ example: 'pay-booking-550e8400' }),
    returnUrl: UrlSchema,
    expiresAt: IsoDateTimeSchema,
  })
  .openapi('CreatePaymentSessionRequest');

export const CreatePaymentSessionResponseSchema = z
  .object({
    transactionId: UuidSchema,
    bookingId: UuidSchema,
    status: PaymentStatusSchema,
    paymentUrl: UrlSchema,
    expiresAt: IsoDateTimeSchema,
  })
  .openapi('CreatePaymentSessionResponse');

export const SendNotificationRequestSchema = z
  .object({
    type: NotificationTypeSchema,
    recipientEmail: EmailSchema,
    recipientName: z.string().trim().min(1).max(150).openapi({ example: 'Nguyen Van A' }),
    bookingCode: BookingCodeSchema.optional(),
    payload: z.record(z.string(), z.unknown()).openapi({
      description:
        'Template data for the email notification (escaped server-side before HTML rendering)',
      example: { showtimeLabel: '19:30 20/12/2026' },
    }),
  })
  .openapi('SendNotificationRequest');

export const SendNotificationResponseSchema = z
  .object({
    notificationId: UuidSchema,
    status: z.enum(['queued', 'sent', 'failed']).openapi({ example: 'sent' }),
  })
  .openapi('SendNotificationResponse');

export type PaymentWebhookHeaders = z.infer<typeof PaymentWebhookHeadersSchema>;
export type PaymentWebhookPayload = z.infer<typeof PaymentWebhookPayloadSchema>;
export type PaymentWebhookAckResponse = z.infer<typeof PaymentWebhookAckResponseSchema>;
export type CreatePaymentSessionRequest = z.infer<typeof CreatePaymentSessionRequestSchema>;
export type CreatePaymentSessionResponse = z.infer<typeof CreatePaymentSessionResponseSchema>;
export type SendNotificationRequest = z.infer<typeof SendNotificationRequestSchema>;
export type SendNotificationResponse = z.infer<typeof SendNotificationResponseSchema>;
