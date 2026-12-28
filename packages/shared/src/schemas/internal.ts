import { z } from '../zod.js';
import {
  BookingCodeSchema,
  EmailSchema,
  IsoDateTimeSchema,
  NotificationTypeSchema,
  PaymentProviderSchema,
  PaymentStatusSchema,
  UuidSchema,
  VndAmountSchema,
  WebhookEventTypeSchema,
} from './common.js';

export const PAYMENT_SESSION_PUBLIC_STATUSES = [
  'PENDING',
  'SUCCESS',
  'FAILED',
  'CANCELLED',
  'EXPIRED',
  'REFUNDED',
] as const;

export const PaymentSessionPublicStatusSchema = z.enum(PAYMENT_SESSION_PUBLIC_STATUSES).openapi({
  description: 'Public payment session lifecycle status returned by Payment Service',
  example: 'PENDING',
});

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
    amount: VndAmountSchema.refine((amount) => amount > 0 && amount <= 2_000_000_000, {
      message: 'amount must be a positive integer up to 2,000,000,000 VND',
    }),
    currency: z.literal('VND').openapi({ example: 'VND' }),
    provider: PaymentProviderSchema.optional(),
    expiresAt: IsoDateTimeSchema.optional(),
  })
  .strict()
  .openapi('CreatePaymentSessionRequest');

export const PaymentSessionResponseSchema = z
  .object({
    paymentId: UuidSchema,
    bookingId: UuidSchema,
    bookingCode: BookingCodeSchema,
    amount: VndAmountSchema.refine((amount) => amount > 0, {
      message: 'amount must be positive',
    }),
    currency: z.literal('VND').openapi({ example: 'VND' }),
    provider: PaymentProviderSchema,
    status: PaymentSessionPublicStatusSchema,
    expiresAt: IsoDateTimeSchema,
    completedAt: IsoDateTimeSchema.nullable(),
    refundedAt: IsoDateTimeSchema.nullable(),
  })
  .openapi('PaymentSessionResponse');

export const CreatePaymentSessionResponseSchema = PaymentSessionResponseSchema.extend({
  checkoutToken: z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/, 'checkoutToken must be a 43-character base64url token')
    .openapi({
      description: 'Per-session 256-bit checkout capability returned once on creation',
      example: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    }),
}).openapi('CreatePaymentSessionResponse');

export const RefundPaymentSessionRequestSchema = z
  .object({
    reason: z.string().trim().min(1).max(255).optional().openapi({
      description: 'Optional cancellation or refund reason',
      example: 'Customer requested cancellation',
    }),
  })
  .strict()
  .openapi('RefundPaymentSessionRequest');

export const RefundPaymentSessionResponseSchema = PaymentSessionResponseSchema.extend({
  webhookDelivered: z.boolean().optional().openapi({
    description: 'Whether the immediate payment.refunded webhook attempt succeeded',
    example: true,
  }),
}).openapi('RefundPaymentSessionResponse');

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

export type PaymentSessionPublicStatus = z.infer<typeof PaymentSessionPublicStatusSchema>;
export type PaymentWebhookHeaders = z.infer<typeof PaymentWebhookHeadersSchema>;
export type PaymentWebhookPayload = z.infer<typeof PaymentWebhookPayloadSchema>;
export type PaymentWebhookAckResponse = z.infer<typeof PaymentWebhookAckResponseSchema>;
export type CreatePaymentSessionRequest = z.infer<typeof CreatePaymentSessionRequestSchema>;
export type PaymentSessionResponse = z.infer<typeof PaymentSessionResponseSchema>;
export type CreatePaymentSessionResponse = z.infer<typeof CreatePaymentSessionResponseSchema>;
export type RefundPaymentSessionRequest = z.infer<typeof RefundPaymentSessionRequestSchema>;
export type RefundPaymentSessionResponse = z.infer<typeof RefundPaymentSessionResponseSchema>;
export type SendNotificationRequest = z.infer<typeof SendNotificationRequestSchema>;
export type SendNotificationResponse = z.infer<typeof SendNotificationResponseSchema>;
