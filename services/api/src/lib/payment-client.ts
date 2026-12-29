import type { PaymentProvider } from '@ctbs/shared';
import { z } from 'zod';
import { parsePositiveInt, requireEnv, type EnvMap } from '../db/config.js';
import { AppError } from './errors.js';

export const DEFAULT_PAYMENT_HTTP_TIMEOUT_MS = 5_000;
export const MAX_PAYMENT_HTTP_TIMEOUT_MS = 30_000;

const API_KEY_PATTERN = /^[!-~]{16,}$/;

export interface PaymentClientConfig {
  baseUrl: string;
  publicBaseUrl: string;
  internalApiKey: string;
  timeoutMs: number;
}

export interface CreatePaymentSessionInput {
  bookingId: string;
  bookingCode: string;
  amountVnd: number;
  idempotencyKey: string;
  paymentProvider?: PaymentProvider;
  expiresAt?: string;
  requestId?: string;
}

export interface CreatedPaymentSessionResult {
  paymentId: string;
  status: string;
  expiresAt: string;
  checkoutToken: string;
  paymentUrl: string;
}

export interface RefundPaymentSessionInput {
  paymentId: string;
  idempotencyKey: string;
  reason?: string;
  requestId?: string;
}

export interface RefundPaymentSessionResult {
  paymentId: string;
  status: 'REFUNDED';
  refundedAt: string | null;
  webhookDelivered?: boolean;
}

export interface PaymentClient {
  createSession(input: CreatePaymentSessionInput): Promise<CreatedPaymentSessionResult>;
  refundSession?(input: RefundPaymentSessionInput): Promise<RefundPaymentSessionResult>;
}

const PaymentServiceSessionResponseSchema = z.object({
  paymentId: z.uuid(),
  status: z.string().min(1),
  expiresAt: z.iso.datetime({ offset: true }),
  checkoutToken: z.string().min(16),
});

const PaymentServiceRefundResponseSchema = z.object({
  paymentId: z.uuid(),
  status: z.literal('REFUNDED'),
  refundedAt: z.iso.datetime({ offset: true }).nullable().optional(),
  webhookDelivered: z.boolean().optional(),
});

function parseHttpBaseUrl(rawUrl: string, envName: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`Invalid environment variable ${envName}: must be a valid URL`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid environment variable ${envName}: must use http or https protocol`);
  }

  return parsed.origin + parsed.pathname.replace(/\/+$/, '');
}

/**
 * Load and fail-fast validate S2S client configuration for calling services/payment.
 */
export function loadPaymentClientConfig(env: EnvMap = process.env): PaymentClientConfig {
  const baseUrl = parseHttpBaseUrl(requireEnv(env, 'PAYMENT_SERVICE_URL'), 'PAYMENT_SERVICE_URL');
  const rawPublicBaseUrl = env.PAYMENT_PUBLIC_URL?.trim();
  const publicBaseUrl = rawPublicBaseUrl
    ? parseHttpBaseUrl(rawPublicBaseUrl, 'PAYMENT_PUBLIC_URL')
    : baseUrl;

  const internalApiKey = requireEnv(env, 'INTERNAL_API_KEY');
  if (!API_KEY_PATTERN.test(internalApiKey)) {
    throw new Error(
      'Invalid environment variable INTERNAL_API_KEY: must be at least 16 visible ASCII characters',
    );
  }

  const timeoutMs = parsePositiveInt(
    env.PAYMENT_HTTP_TIMEOUT_MS,
    DEFAULT_PAYMENT_HTTP_TIMEOUT_MS,
    'PAYMENT_HTTP_TIMEOUT_MS',
  );
  if (timeoutMs > MAX_PAYMENT_HTTP_TIMEOUT_MS) {
    throw new Error(
      `Invalid environment variable PAYMENT_HTTP_TIMEOUT_MS: must not exceed ${MAX_PAYMENT_HTTP_TIMEOUT_MS}ms`,
    );
  }

  return {
    baseUrl,
    publicBaseUrl,
    internalApiKey,
    timeoutMs,
  };
}

/**
 * Create an HTTP client that calls services/payment with X-API-Key, Idempotency-Key,
 * X-Request-ID correlation, and a strict AbortSignal timeout.
 */
export function createHttpPaymentClient(
  config: PaymentClientConfig,
  fetchImpl: typeof fetch = fetch,
): PaymentClient {
  const endpointUrl = `${config.baseUrl}/payments/sessions`;

  return {
    async createSession(input: CreatePaymentSessionInput): Promise<CreatedPaymentSessionResult> {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-API-Key': config.internalApiKey,
        'Idempotency-Key': input.idempotencyKey,
      };
      if (input.requestId) {
        headers['X-Request-ID'] = input.requestId;
      }

      let response: Response;
      try {
        response = await fetchImpl(endpointUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            bookingId: input.bookingId,
            bookingCode: input.bookingCode,
            amount: input.amountVnd,
            currency: 'VND',
            ...(input.paymentProvider !== undefined ? { provider: input.paymentProvider } : {}),
            ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(config.timeoutMs),
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'TimeoutError') {
          throw new AppError(504, 'PAYMENT_SERVICE_TIMEOUT', 'Payment service timed out');
        }
        throw new AppError(
          502,
          'PAYMENT_SERVICE_UNAVAILABLE',
          'Unable to initiate payment session',
        );
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new AppError(
          502,
          'PAYMENT_SERVICE_UNAVAILABLE',
          'Unable to initiate payment session',
        );
      }

      let parsedJson: unknown;
      try {
        parsedJson = await response.json();
      } catch {
        throw new AppError(
          502,
          'PAYMENT_SERVICE_UNAVAILABLE',
          'Unable to initiate payment session',
        );
      }

      const parsed = PaymentServiceSessionResponseSchema.safeParse(parsedJson);
      if (!parsed.success) {
        throw new AppError(
          502,
          'PAYMENT_SERVICE_UNAVAILABLE',
          'Unable to initiate payment session',
        );
      }

      return {
        paymentId: parsed.data.paymentId,
        status: parsed.data.status,
        expiresAt: parsed.data.expiresAt,
        checkoutToken: parsed.data.checkoutToken,
        paymentUrl: `${config.publicBaseUrl}/payments/sessions/${parsed.data.paymentId}/checkout`,
      };
    },

    async refundSession(input: RefundPaymentSessionInput): Promise<RefundPaymentSessionResult> {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-API-Key': config.internalApiKey,
        'Idempotency-Key': input.idempotencyKey,
      };
      if (input.requestId) {
        headers['X-Request-ID'] = input.requestId;
      }

      const trimmedReason = input.reason?.trim();
      const refundUrl = `${config.baseUrl}/payments/sessions/${encodeURIComponent(input.paymentId)}/refund`;

      let response: Response;
      try {
        response = await fetchImpl(refundUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(trimmedReason ? { reason: trimmedReason.slice(0, 255) } : {}),
          redirect: 'error',
          signal: AbortSignal.timeout(config.timeoutMs),
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'TimeoutError') {
          throw new AppError(
            504,
            'PAYMENT_SERVICE_TIMEOUT',
            'Payment service timed out while processing refund',
          );
        }
        throw new AppError(502, 'PAYMENT_SERVICE_UNAVAILABLE', 'Unable to process payment refund');
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        if (response.status === 409) {
          throw new AppError(
            409,
            'PAYMENT_REFUND_REJECTED',
            'Payment service rejected refund request',
          );
        }
        throw new AppError(502, 'PAYMENT_REFUND_FAILED', 'Unable to process payment refund');
      }

      let parsedJson: unknown;
      try {
        parsedJson = await response.json();
      } catch {
        throw new AppError(
          502,
          'PAYMENT_REFUND_FAILED',
          'Invalid refund response from payment service',
        );
      }

      const parsed = PaymentServiceRefundResponseSchema.safeParse(parsedJson);
      if (!parsed.success) {
        throw new AppError(
          502,
          'PAYMENT_REFUND_FAILED',
          'Invalid refund response from payment service',
        );
      }

      return {
        paymentId: parsed.data.paymentId,
        status: parsed.data.status,
        refundedAt: parsed.data.refundedAt ?? null,
        ...(parsed.data.webhookDelivered !== undefined
          ? { webhookDelivered: parsed.data.webhookDelivered }
          : {}),
      };
    },
  };
}
