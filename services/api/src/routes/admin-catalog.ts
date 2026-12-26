import {
  CreateCinemaRequestSchema,
  CreateConcessionItemRequestSchema,
  CreateGenreRequestSchema,
  CreateMovieRequestSchema,
  CreatePricingRuleRequestSchema,
  CreateScreenRequestSchema,
  ReplaceScreenSeatsRequestSchema,
  UpdateCinemaRequestSchema,
  UpdateMovieRequestSchema,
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

const MovieIdParamsSchema = z.object({
  movieId: UuidSchema,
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

  router.get('/screens/:screenId/seats', ...adminGuard, async (req, res) => {
    const { screenId } = parseWithSchema(ScreenIdParamsSchema, req.params, 'Invalid screenId');
    const result = await repo.getScreenSeats(screenId);
    if (!result) {
      throw new AppError(404, 'SCREEN_NOT_FOUND', 'Screen not found');
    }
    res.status(200).json(result);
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

  router.post('/genres', ...adminGuard, async (req, res) => {
    const body = parseWithSchema(CreateGenreRequestSchema, req.body, 'Invalid genre payload');
    const genre = await repo.createGenre(body);
    res.status(201).json(genre);
  });

  router.post('/movies', ...adminGuard, async (req, res) => {
    const body = parseWithSchema(CreateMovieRequestSchema, req.body, 'Invalid movie payload');
    const movie = await repo.createMovie(body);
    res.status(201).json(movie);
  });

  router.patch('/movies/:movieId', ...adminGuard, async (req, res) => {
    const { movieId } = parseWithSchema(MovieIdParamsSchema, req.params, 'Invalid movieId');
    const body = parseWithSchema(
      UpdateMovieRequestSchema,
      req.body,
      'Invalid movie update payload',
    );
    const movie = await repo.updateMovie(movieId, body);
    if (!movie) {
      throw new AppError(404, 'MOVIE_NOT_FOUND', 'Movie not found');
    }
    res.status(200).json(movie);
  });

  router.post('/pricing-rules', ...adminGuard, async (req, res) => {
    const body = parseWithSchema(
      CreatePricingRuleRequestSchema,
      req.body,
      'Invalid pricing rule payload',
    );
    const rule = await repo.createPricingRule(body);
    if (!rule) {
      throw new AppError(404, 'CINEMA_NOT_FOUND', 'Cinema not found');
    }
    res.status(201).json(rule);
  });

  router.post('/concessions', ...adminGuard, async (req, res) => {
    const body = parseWithSchema(
      CreateConcessionItemRequestSchema,
      req.body,
      'Invalid concession item payload',
    );
    const concession = await repo.createConcessionItem(body);
    if (!concession) {
      throw new AppError(404, 'CINEMA_NOT_FOUND', 'Cinema not found');
    }
    res.status(201).json(concession);
  });

  return router;
}
