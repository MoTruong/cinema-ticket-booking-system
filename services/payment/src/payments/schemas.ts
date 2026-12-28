import { PaymentProviderSchema } from '@ctbs/shared';
import { z } from 'zod';

export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
export const CHECKOUT_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const createPaymentSchema = z
  .object({
    bookingId: z.uuid(),
    bookingCode: z
      .string()
      .trim()
      .min(4)
      .max(16)
      .regex(/^[A-Z0-9-]{4,16}$/),
    amount: z.number().int().positive().max(2_000_000_000),
    currency: z.literal('VND'),
    provider: PaymentProviderSchema.optional(),
    expiresAt: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();

export const checkoutSchema = z
  .object({ outcome: z.enum(['SUCCESS', 'FAILED', 'CANCELLED']) })
  .strict();

export const refundPaymentSchema = z
  .object({
    reason: z.string().trim().min(1).max(255).optional(),
  })
  .strict();

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;
export type CheckoutOutcome = z.infer<typeof checkoutSchema>['outcome'];
export type RefundPaymentInput = z.infer<typeof refundPaymentSchema>;
