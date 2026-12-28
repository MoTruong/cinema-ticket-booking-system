import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { createApiKeyMiddleware } from '../middleware/api-key.js';
import type { WebhookDispatcher } from '../webhooks/dispatcher.js';
import { PaymentRepository } from './repository.js';
import {
  CHECKOUT_TOKEN_PATTERN,
  checkoutSchema,
  createPaymentSchema,
  IDEMPOTENCY_KEY_PATTERN,
  refundPaymentSchema,
} from './schemas.js';
import { toPaymentDto } from './types.js';

const paymentIdSchema = z.uuid();

function validationError(res: Response): void {
  res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid request' } });
}

function singleHeader(req: Request, name: string): string | undefined {
  const value = req.headers[name];
  return typeof value === 'string' ? value : undefined;
}

function checkoutToken(req: Request): string | undefined {
  const authorization = singleHeader(req, 'authorization');
  if (!authorization) return undefined;
  const match = /^Bearer +([A-Za-z0-9_-]{43})$/i.exec(authorization);
  const token = match?.[1];
  if (!token || !CHECKOUT_TOKEN_PATTERN.test(token)) return undefined;
  return token;
}

export interface PaymentRoutesOptions {
  repository: PaymentRepository;
  dispatcher: WebhookDispatcher;
  internalApiKey: string;
  sessionTtlSeconds: number;
  webhookUrl: string;
  checkoutRateLimit?: number;
}

export function createPaymentRouter(options: PaymentRoutesOptions): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  const requireApiKey = createApiKeyMiddleware(options.internalApiKey);
  const checkoutLimiter = rateLimit({
    windowMs: 60_000,
    limit: options.checkoutRateLimit ?? 20,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res
        .status(429)
        .json({ error: { code: 'RATE_LIMITED', message: 'Too many checkout attempts' } });
    },
  });

  router.post('/sessions', requireApiKey, async (req, res, next) => {
    try {
      const parsed = createPaymentSchema.safeParse(req.body);
      const idempotencyKey = singleHeader(req, 'idempotency-key');
      if (!parsed.success || !idempotencyKey || !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
        validationError(res);
        return;
      }
      if (parsed.data.expiresAt !== undefined) {
        const requestedMs = Date.parse(parsed.data.expiresAt);
        if (!Number.isFinite(requestedMs) || requestedMs <= Date.now()) {
          res.status(400).json({
            error: { code: 'VALIDATION_ERROR', message: 'expiresAt must be in the future' },
          });
          return;
        }
      }
      const result = await options.repository.create(
        parsed.data,
        idempotencyKey,
        String(req.id),
        options.sessionTtlSeconds,
      );
      if (result.kind === 'invalid_expires_at') {
        res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'expiresAt must be in the future' },
        });
        return;
      }
      if (result.kind === 'conflict') {
        res.status(409).json({
          error: { code: 'IDEMPOTENCY_CONFLICT', message: 'Idempotency key already used' },
        });
        return;
      }
      res.status(result.kind === 'created' ? 201 : 200).json({
        ...toPaymentDto(result.payment),
        checkoutToken: result.checkoutToken,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/sessions/:id', requireApiKey, async (req, res, next) => {
    try {
      const id = paymentIdSchema.safeParse(req.params.id);
      if (!id.success) {
        validationError(res);
        return;
      }
      const payment = await options.repository.getById(id.data);
      if (!payment) {
        res
          .status(404)
          .json({ error: { code: 'PAYMENT_NOT_FOUND', message: 'Payment not found' } });
        return;
      }
      res.json(toPaymentDto(payment));
    } catch (error) {
      next(error);
    }
  });

  router.post('/sessions/:id/checkout', checkoutLimiter, async (req, res, next) => {
    try {
      const id = paymentIdSchema.safeParse(req.params.id);
      const body = checkoutSchema.safeParse(req.body);
      const token = checkoutToken(req);
      if (!id.success || !body.success) {
        validationError(res);
        return;
      }
      if (!token) {
        res
          .status(404)
          .json({ error: { code: 'PAYMENT_NOT_FOUND', message: 'Payment not found' } });
        return;
      }
      // Normalize authorization failures to 404 to avoid exposing payment identifiers.
      const result = await options.repository.checkout(
        id.data,
        token,
        body.data.outcome,
        String(req.id),
        options.webhookUrl,
      );
      if (result.kind === 'not_found') {
        res
          .status(404)
          .json({ error: { code: 'PAYMENT_NOT_FOUND', message: 'Payment not found' } });
        return;
      }
      if (result.kind === 'conflict') {
        res.status(409).json({
          error: { code: 'INVALID_PAYMENT_STATE', message: 'Payment is already terminal' },
          payment: toPaymentDto(result.payment),
        });
        return;
      }
      if (result.kind === 'booking_already_paid') {
        res.status(409).json({
          error: { code: 'BOOKING_ALREADY_PAID', message: 'Booking is already paid' },
          payment: toPaymentDto(result.payment),
        });
        return;
      }
      if (result.kind === 'expired') {
        res.status(409).json({
          error: { code: 'PAYMENT_EXPIRED', message: 'Payment session has expired' },
          payment: toPaymentDto(result.payment),
        });
        return;
      }
      let webhookDelivered: boolean | undefined;
      if (result.kind === 'updated') {
        webhookDelivered = await options.dispatcher.dispatch(result.deliveryId, String(req.id));
      } else if (result.kind === 'existing' && result.pendingDeliveryId) {
        webhookDelivered = await options.dispatcher.dispatch(
          result.pendingDeliveryId,
          String(req.id),
        );
      }
      res.json({
        ...toPaymentDto(result.payment),
        ...(webhookDelivered !== undefined ? { webhookDelivered } : {}),
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/sessions/:id/refund', requireApiKey, async (req, res, next) => {
    try {
      const id = paymentIdSchema.safeParse(req.params.id);
      const body = refundPaymentSchema.safeParse(req.body ?? {});
      const idempotencyKey = singleHeader(req, 'idempotency-key');
      if (
        !id.success ||
        !body.success ||
        !idempotencyKey ||
        !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)
      ) {
        validationError(res);
        return;
      }
      const result = await options.repository.refund(
        id.data,
        idempotencyKey,
        String(req.id),
        options.webhookUrl,
        body.data.reason,
      );
      if (result.kind === 'not_found') {
        res
          .status(404)
          .json({ error: { code: 'PAYMENT_NOT_FOUND', message: 'Payment not found' } });
        return;
      }
      if (result.kind === 'idempotency_conflict') {
        res.status(409).json({
          error: { code: 'IDEMPOTENCY_CONFLICT', message: 'Idempotency key already used' },
        });
        return;
      }
      if (result.kind === 'invalid_state') {
        res.status(409).json({
          error: {
            code: 'INVALID_PAYMENT_STATE',
            message: 'Only succeeded payments can be refunded',
          },
          payment: toPaymentDto(result.payment),
        });
        return;
      }
      let webhookDelivered: boolean | undefined;
      if (result.kind === 'refunded') {
        webhookDelivered = await options.dispatcher.dispatch(result.deliveryId, String(req.id));
      } else if (result.kind === 'existing' && result.pendingDeliveryId) {
        webhookDelivered = await options.dispatcher.dispatch(
          result.pendingDeliveryId,
          String(req.id),
        );
      }
      res.json({
        ...toPaymentDto(result.payment),
        ...(webhookDelivered !== undefined ? { webhookDelivered } : {}),
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export { PaymentRepository };
