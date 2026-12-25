import { CheckInTicketRequestSchema, type CheckInTicketRequest } from '@ctbs/shared';
import { Router, type Request, type RequestHandler } from 'express';
import type { AuthConfig } from '../auth/config.js';
import type { BookingPolicyConfig } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { createRouteRateLimiter } from '../lib/security.js';
import { parseWithSchema } from '../lib/validation.js';
import { createAuthenticateMiddleware } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { scopeToCinema } from '../middlewares/scope-to-cinema.js';
import { DEFAULT_BOOKING_POLICY, type BookingsRepository } from '../repositories/bookings.js';

export interface TicketsRouterOptions {
  authConfig?: AuthConfig;
  bookingPolicy?: Partial<BookingPolicyConfig>;
}

function createRequireAuthMiddleware(authConfig?: AuthConfig): RequestHandler {
  if (authConfig) {
    return createAuthenticateMiddleware(authConfig);
  }
  return (_req, _res, next) => {
    next(new AppError(500, 'AUTH_NOT_CONFIGURED', 'Authentication configuration is missing'));
  };
}

/**
 * Create the /api/v1/tickets router for single-use cinema-scoped e-ticket QR check-in.
 */
export function createTicketsRouter(
  repo: BookingsRepository,
  options: TicketsRouterOptions = {},
): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const requireAuth = createRequireAuthMiddleware(options.authConfig);

  const checkInLimiter = createRouteRateLimiter({
    windowMs:
      options.bookingPolicy?.checkInRateLimitWindowMs ??
      DEFAULT_BOOKING_POLICY.checkInRateLimitWindowMs,
    max: options.bookingPolicy?.checkInRateLimitMax ?? DEFAULT_BOOKING_POLICY.checkInRateLimitMax,
    message: 'Too many check-in attempts, please try again shortly',
  });

  const validateCheckInBody: RequestHandler = (req, _res, next) => {
    req.body = parseWithSchema(CheckInTicketRequestSchema, req.body, 'Invalid check-in payload');
    next();
  };

  const resolveShowtimeCinemaId = async (req: Request): Promise<string> => {
    const { showtimeId } = req.body as CheckInTicketRequest;
    const cinemaId = await repo.getShowtimeCinemaId(showtimeId);
    if (!cinemaId) {
      throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime not found');
    }
    return cinemaId;
  };

  router.post(
    '/check-in',
    checkInLimiter,
    requireAuth,
    authorize('staff', 'manager', 'admin'),
    validateCheckInBody,
    scopeToCinema({ resolveCinemaId: resolveShowtimeCinemaId }),
    async (req, res) => {
      const payload = req.body as CheckInTicketRequest;
      const actorRole = req.auth!.role as 'staff' | 'manager' | 'admin';
      const scopedCinemaId = actorRole === 'admin' ? null : (req.scopedCinemaId ?? null);

      const result = await repo.checkInTicket({
        showtimeId: payload.showtimeId,
        ticketQrCode: payload.ticketQrCode,
        actorUserId: req.auth!.userId,
        actorRole,
        scopedCinemaId,
      });

      res.status(200).json(result);
    },
  );

  return router;
}
