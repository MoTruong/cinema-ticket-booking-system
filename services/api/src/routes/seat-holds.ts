import { HoldSeatsRequestSchema, UuidSchema, z } from '@ctbs/shared';
import { Router, type RequestHandler } from 'express';
import type { AuthConfig } from '../auth/config.js';
import { createRouteRateLimiter } from '../lib/security.js';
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

/**
 * Create the /api/v1/seat-holds router for atomic temporary seat locking and release.
 */
export function createSeatHoldsRouter(
  repo: SeatHoldsShowtimesRepository,
  options: SeatHoldsRouterOptions = {},
): Router {
  const router = Router();
  const seatHoldLimiter = createRouteRateLimiter({
    windowMs: options.rateLimitWindowMs ?? 60_000,
    max: options.rateLimitMax ?? 20,
    message: 'Too many seat hold attempts, please try again shortly',
  });
  const releaseHoldLimiter = createRouteRateLimiter({
    windowMs: options.rateLimitWindowMs ?? 60_000,
    max: options.rateLimitMax ?? 20,
    message: 'Too many seat release attempts, please try again shortly',
  });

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

  router.delete('/:holdToken', releaseHoldLimiter, optionalAuth, async (req, res) => {
    const { holdToken } = parseWithSchema(HoldTokenParamsSchema, req.params, 'Invalid holdToken');
    await repo.releaseSeatHolds(holdToken, req.auth?.userId);

    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ message: 'Held seats released' });
  });

  return router;
}
