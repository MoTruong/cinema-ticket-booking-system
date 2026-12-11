import { ShowtimeListQuerySchema, UuidSchema, z } from '@ctbs/shared';
import { Router } from 'express';
import { AppError } from '../lib/errors.js';
import { parseWithSchema } from '../lib/validation.js';
import type { ShowtimesRepository } from '../repositories/showtimes.js';

const ShowtimeIdParamsSchema = z.object({
  showtimeId: UuidSchema,
});

const CinemaFilterQuerySchema = z.object({
  cinemaId: UuidSchema.optional(),
});

/**
 * Create the public /api/v1/showtimes router.
 */
export function createShowtimesRouter(
  repo: Pick<ShowtimesRepository, 'listShowtimes' | 'getShowtimeById'>,
): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const query = parseWithSchema(
      ShowtimeListQuerySchema,
      req.query,
      'Invalid showtime query parameters',
    );
    const result = await repo.listShowtimes(query);
    res.status(200).json(result);
  });

  router.get('/:showtimeId', async (req, res) => {
    const { showtimeId } = parseWithSchema(
      ShowtimeIdParamsSchema,
      req.params,
      'Invalid showtimeId',
    );
    const showtime = await repo.getShowtimeById(showtimeId);
    if (!showtime) {
      throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime not found');
    }
    res.status(200).json(showtime);
  });

  return router;
}

/**
 * Create the public /api/v1/pricing-rules router.
 */
export function createPricingRulesRouter(
  repo: Pick<ShowtimesRepository, 'listPricingRules'>,
): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const { cinemaId } = parseWithSchema(
      CinemaFilterQuerySchema,
      req.query,
      'Invalid cinemaId filter',
    );
    const rules = await repo.listPricingRules(cinemaId);
    res.status(200).json({ data: rules });
  });

  return router;
}

/**
 * Create the public /api/v1/concessions router.
 */
export function createConcessionsRouter(
  repo: Pick<ShowtimesRepository, 'listConcessions'>,
): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const { cinemaId } = parseWithSchema(
      CinemaFilterQuerySchema,
      req.query,
      'Invalid cinemaId filter',
    );
    const items = await repo.listConcessions(cinemaId);
    res.status(200).json({ data: items });
  });

  return router;
}
