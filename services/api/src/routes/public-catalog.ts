import { Router } from 'express';
import type { PublicCatalogRepositories } from '../repositories/index.js';
import { createCinemasRouter } from './cinemas.js';
import { createGenresRouter, createMoviesRouter } from './movies.js';
import {
  createConcessionsRouter,
  createPricingRulesRouter,
  createShowtimesRouter,
} from './showtimes.js';

/**
 * Mount all public read-only catalog and showtime endpoints under /api/v1.
 */
export function createPublicCatalogRouter(repos: PublicCatalogRepositories): Router {
  const router = Router();

  router.use('/cinemas', createCinemasRouter(repos.cinemas));
  router.use('/genres', createGenresRouter(repos.movies));
  router.use('/movies', createMoviesRouter(repos.movies));
  router.use('/showtimes', createShowtimesRouter(repos.showtimes));
  router.use('/pricing-rules', createPricingRulesRouter(repos.showtimes));
  router.use('/concessions', createConcessionsRouter(repos.showtimes));

  return router;
}
