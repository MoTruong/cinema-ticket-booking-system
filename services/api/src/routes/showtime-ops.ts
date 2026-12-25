import {
  CreateShowtimeRequestSchema,
  ShowtimeAttendeeListQuerySchema,
  UpdateShowtimeStatusRequestSchema,
  UuidSchema,
  type CreateShowtimeRequest,
  z,
} from '@ctbs/shared';
import { Router, type Request, type RequestHandler } from 'express';
import type { AuthConfig } from '../auth/config.js';
import { AppError } from '../lib/errors.js';
import { parseWithSchema } from '../lib/validation.js';
import { createAuthenticateMiddleware } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { scopeToCinema } from '../middlewares/scope-to-cinema.js';
import type { SeatHoldsShowtimesRepository } from '../repositories/seat-holds-showtimes.js';

export interface ShowtimeOpsRouterOptions {
  authConfig?: AuthConfig;
}

const ShowtimeIdParamsSchema = z.object({
  showtimeId: UuidSchema,
});

const SeatMapQuerySchema = z.object({
  holdToken: UuidSchema.optional(),
});

function createRequireAuthMiddleware(authConfig?: AuthConfig): RequestHandler {
  if (authConfig) {
    return createAuthenticateMiddleware(authConfig);
  }
  return (_req, _res, next) => {
    next(new AppError(500, 'AUTH_NOT_CONFIGURED', 'Authentication configuration is missing'));
  };
}

/**
 * Create the /api/v1/showtimes router for real-time seat maps, showtime scheduling,
 * and scoped showtime status transitions.
 */
export function createShowtimeOpsRouter(
  repo: SeatHoldsShowtimesRepository,
  options: ShowtimeOpsRouterOptions = {},
): Router {
  const router = Router();
  const requireAuth = createRequireAuthMiddleware(options.authConfig);

  const validateShowtimeIdParam: RequestHandler = (req, _res, next) => {
    parseWithSchema(ShowtimeIdParamsSchema, req.params, 'Invalid showtimeId');
    next();
  };

  const resolveShowtimeCinemaId = async (req: Request): Promise<string> => {
    const { showtimeId } = ShowtimeIdParamsSchema.parse(req.params);
    const cinemaId = await repo.getShowtimeCinemaId(showtimeId);
    if (!cinemaId) {
      throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime not found');
    }
    return cinemaId;
  };

  router.get('/:showtimeId/seats', async (req, res) => {
    const { showtimeId } = parseWithSchema(
      ShowtimeIdParamsSchema,
      req.params,
      'Invalid showtimeId',
    );
    const { holdToken } = parseWithSchema(
      SeatMapQuerySchema,
      req.query,
      'Invalid seat map query parameters',
    );

    const seatMap = await repo.getShowtimeSeatMap(showtimeId, holdToken);
    if (!seatMap) {
      throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime not found');
    }

    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(seatMap);
  });

  router.get(
    '/:showtimeId/attendees',
    requireAuth,
    authorize('staff', 'manager', 'admin'),
    validateShowtimeIdParam,
    scopeToCinema({ resolveCinemaId: resolveShowtimeCinemaId }),
    async (req, res) => {
      const { showtimeId } = ShowtimeIdParamsSchema.parse(req.params);
      const query = parseWithSchema(
        ShowtimeAttendeeListQuerySchema,
        req.query,
        'Invalid attendee query parameters',
      );
      const scopedCinemaId = req.auth!.role === 'admin' ? null : (req.scopedCinemaId ?? null);

      const attendees = await repo.listShowtimeAttendees({
        showtimeId,
        scopedCinemaId,
        query,
      });
      if (!attendees) {
        throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime not found');
      }

      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(attendees);
    },
  );

  const validateCreateShowtimeBody: RequestHandler = (req, _res, next) => {
    req.body = parseWithSchema(CreateShowtimeRequestSchema, req.body, 'Invalid showtime payload');
    next();
  };

  router.post(
    '/',
    requireAuth,
    authorize('manager', 'admin'),
    validateCreateShowtimeBody,
    scopeToCinema({ bodyField: 'cinemaId', requireTargetForScopedRoles: true }),
    async (req, res) => {
      const payload = req.body as CreateShowtimeRequest;
      const showtime = await repo.createShowtime({
        ...payload,
        createdBy: req.auth!.userId,
      });
      res.status(201).json(showtime);
    },
  );

  router.patch(
    '/:showtimeId/status',
    requireAuth,
    authorize('manager', 'admin'),
    validateShowtimeIdParam,
    scopeToCinema({ resolveCinemaId: resolveShowtimeCinemaId }),
    async (req, res) => {
      const { showtimeId } = ShowtimeIdParamsSchema.parse(req.params);
      const { status } = parseWithSchema(
        UpdateShowtimeStatusRequestSchema,
        req.body,
        'Invalid showtime status payload',
      );
      const updated = await repo.updateShowtimeStatus(showtimeId, status);
      res.status(200).json(updated);
    },
  );

  return router;
}
