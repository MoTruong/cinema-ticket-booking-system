import { HoldSeatsRequestSchema, UuidSchema, z } from '@ctbs/shared';
import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AuthConfig } from '../auth/config.js';
import { getRequestId } from '../lib/errors.js';
import { parseWithSchema } from '../lib/validation.js';
import { createAuthenticateMiddleware } from '../middlewares/authenticate.js';
import type { SeatHoldsShowtimesRepository } from '../repositories/seat-holds-showtimes.js';

export interface SeatHoldsRouterOptions {
  authConfig?: AuthConfig;
  rateLimitWindowMs?: number;
  rateLimitMax?: number;
}

const HoldTokenParamsSchema = z.object({
  holdToken: UuidSchema,
});

function createSeatHoldRateLimiter(windowMs: number, max: number): RequestHandler {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const requestId = getRequestId(req, res);
      res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many seat hold attempts, please try again shortly',
        },
        ...(requestId !== undefined ? { requestId } : {}),
      });
    },
  });
}

/**
 * Create the /api/v1/seat-holds router for atomic temporary seat locking and release.
 */
export function createSeatHoldsRouter(
  repo: SeatHoldsShowtimesRepository,
  options: SeatHoldsRouterOptions = {},
): Router {
  const router = Router();
  const seatHoldLimiter = createSeatHoldRateLimiter(
    options.rateLimitWindowMs ?? 60_000,
    options.rateLimitMax ?? 20,
  );

  const optionalAuth: RequestHandler = options.authConfig
    ? createAuthenticateMiddleware(options.authConfig, { optional: true })
    : (_req, _res, next) => next();

  router.post('/', seatHoldLimiter, optionalAuth, async (req, res) => {
    const payload = parseWithSchema(HoldSeatsRequestSchema, req.body, 'Invalid seat hold payload');
    const result = await repo.holdSeats({
      showtimeId: payload.showtimeId,
      seatIds: payload.seatIds,
      ...(payload.holdToken !== undefined ? { holdToken: payload.holdToken } : {}),
      ...(req.auth?.userId !== undefined ? { userId: req.auth.userId } : {}),
      ...(req.ip !== undefined ? { ipAddress: req.ip } : {}),
    });

    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(result);
  });

  router.delete('/:holdToken', async (req, res) => {
    const { holdToken } = parseWithSchema(HoldTokenParamsSchema, req.params, 'Invalid holdToken');
    await repo.releaseSeatHolds(holdToken);

    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ message: 'Held seats released' });
  });

  return router;
}
