import { z } from '../zod.js';

/** Contract emitted by Payment Service to Core API. */
export const PaymentWebhookPayloadSchema = z
  .object({
    eventId: z.uuid(),
    eventType: z.enum(['payment.succeeded', 'payment.failed', 'payment.cancelled']),
    transactionId: z.uuid(),
    bookingId: z.uuid(),
    bookingCode: z
      .string()
      .min(4)
      .max(16)
      .regex(/^[A-Z0-9-]+$/),
    amountVnd: z.number().int().positive(),
    currency: z.literal('VND'),
    provider: z.enum(['mock_gateway', 'mock_vnpay', 'mock_momo', 'mock_card']),
    status: z.enum(['SUCCESS', 'FAILED', 'CANCELLED']),
    occurredAt: z.iso.datetime(),
    failureReason: z.string().nullable(),
  })
  .strict();

export type PaymentWebhookPayload = z.infer<typeof PaymentWebhookPayloadSchema>;
