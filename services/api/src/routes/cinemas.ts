import { CinemaListQuerySchema, UuidSchema, z } from '@ctbs/shared';
import { Router } from 'express';
import { AppError } from '../lib/errors.js';
import { parseWithSchema } from '../lib/validation.js';
import type { CinemasRepository } from '../repositories/cinemas.js';

const CinemaIdParamsSchema = z.object({
  cinemaId: UuidSchema,
});

/**
 * Create the public /api/v1/cinemas router.
 */
export function createCinemasRouter(repo: CinemasRepository): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const query = parseWithSchema(
      CinemaListQuerySchema,
      req.query,
      'Invalid cinema query parameters',
    );
    const result = await repo.listCinemas(query);
    res.status(200).json(result);
  });

  router.get('/:cinemaId', async (req, res) => {
    const { cinemaId } = parseWithSchema(CinemaIdParamsSchema, req.params, 'Invalid cinemaId');
    const cinema = await repo.getCinemaById(cinemaId);
    if (!cinema) {
      throw new AppError(404, 'CINEMA_NOT_FOUND', 'Cinema not found');
    }
    res.status(200).json(cinema);
  });

  router.get('/:cinemaId/screens', async (req, res) => {
    const { cinemaId } = parseWithSchema(CinemaIdParamsSchema, req.params, 'Invalid cinemaId');
    const screens = await repo.listCinemaScreens(cinemaId);
    if (!screens) {
      throw new AppError(404, 'CINEMA_NOT_FOUND', 'Cinema not found');
    }
    res.status(200).json({ data: screens });
  });

  return router;
}
