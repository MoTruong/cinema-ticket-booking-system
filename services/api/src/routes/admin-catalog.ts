import {
  CreateCinemaRequestSchema,
  CreateScreenRequestSchema,
  ReplaceScreenSeatsRequestSchema,
  UpdateCinemaRequestSchema,
  UuidSchema,
  z,
} from '@ctbs/shared';
import { Router } from 'express';
import type { AuthConfig } from '../auth/config.js';
import { AppError } from '../lib/errors.js';
import { parseWithSchema } from '../lib/validation.js';
import { createAuthenticateMiddleware } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import type { AdminCatalogRepository } from '../repositories/admin-catalog.js';

const CinemaIdParamsSchema = z.object({
  cinemaId: UuidSchema,
});

const ScreenIdParamsSchema = z.object({
  screenId: UuidSchema,
});

/**
 * Create the admin catalog CRUD router mounted under /api/v1.
 * Every route enforces JWT authentication and admin RBAC per-route so
 * unrelated /api/v1 routes are never intercepted.
 */
export function createAdminCatalogRouter(
  repo: AdminCatalogRepository,
  authConfig: AuthConfig,
): Router {
  const router = Router();
  const adminGuard = [createAuthenticateMiddleware(authConfig), authorize('admin')];

  router.post('/cinemas', ...adminGuard, async (req, res) => {
    const body = parseWithSchema(CreateCinemaRequestSchema, req.body, 'Invalid cinema payload');
    const cinema = await repo.createCinema(body);
    res.status(201).json(cinema);
  });

  router.patch('/cinemas/:cinemaId', ...adminGuard, async (req, res) => {
    const { cinemaId } = parseWithSchema(CinemaIdParamsSchema, req.params, 'Invalid cinemaId');
    const body = parseWithSchema(
      UpdateCinemaRequestSchema,
      req.body,
      'Invalid cinema update payload',
    );
    const cinema = await repo.updateCinema(cinemaId, body);
    if (!cinema) {
      throw new AppError(404, 'CINEMA_NOT_FOUND', 'Cinema not found');
    }
    res.status(200).json(cinema);
  });

  router.post('/cinemas/:cinemaId/screens', ...adminGuard, async (req, res) => {
    const { cinemaId } = parseWithSchema(CinemaIdParamsSchema, req.params, 'Invalid cinemaId');
    const body = parseWithSchema(CreateScreenRequestSchema, req.body, 'Invalid screen payload');
    const screen = await repo.createCinemaScreen(cinemaId, body);
    if (!screen) {
      throw new AppError(404, 'CINEMA_NOT_FOUND', 'Cinema not found');
    }
    res.status(201).json(screen);
  });

  router.put('/screens/:screenId/seats', ...adminGuard, async (req, res) => {
    const { screenId } = parseWithSchema(ScreenIdParamsSchema, req.params, 'Invalid screenId');
    const body = parseWithSchema(
      ReplaceScreenSeatsRequestSchema,
      req.body,
      'Invalid screen seat layout',
    );
    const seats = await repo.replaceScreenSeats(screenId, body);
    if (!seats) {
      throw new AppError(404, 'SCREEN_NOT_FOUND', 'Screen not found');
    }
    res.status(200).json({ data: seats });
  });

  return router;
}
