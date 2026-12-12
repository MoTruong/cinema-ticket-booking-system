import { MovieAutocompleteQuerySchema, MovieListQuerySchema, UuidSchema, z } from '@ctbs/shared';
import { Router } from 'express';
import { AppError } from '../lib/errors.js';
import { parseWithSchema } from '../lib/validation.js';
import type { MoviesRepository } from '../repositories/movies.js';

const MovieIdParamsSchema = z.object({
  movieId: UuidSchema,
});

/**
 * Create the public /api/v1/genres router.
 */
export function createGenresRouter(repo: Pick<MoviesRepository, 'listGenres'>): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const genres = await repo.listGenres();
    res.status(200).json({ data: genres });
  });

  return router;
}

/**
 * Create the public /api/v1/movies router (registers /autocomplete before /:movieId).
 */
export function createMoviesRouter(repo: MoviesRepository): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const query = parseWithSchema(
      MovieListQuerySchema,
      req.query,
      'Invalid movie query parameters',
    );
    const result = await repo.listMovies(query);
    res.status(200).json(result);
  });

  router.get('/autocomplete', async (req, res) => {
    const query = parseWithSchema(
      MovieAutocompleteQuerySchema,
      req.query,
      'Invalid autocomplete query parameters',
    );
    const items = await repo.autocompleteMovies(query);
    res.status(200).json({ data: items });
  });

  router.get('/:movieId', async (req, res) => {
    const { movieId } = parseWithSchema(MovieIdParamsSchema, req.params, 'Invalid movieId');
    const movie = await repo.getMovieById(movieId);
    if (!movie) {
      throw new AppError(404, 'MOVIE_NOT_FOUND', 'Movie not found');
    }
    res.status(200).json(movie);
  });

  return router;
}
