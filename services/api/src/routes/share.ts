import { Router } from 'express';
import type { ShareRepository } from '../repositories/share.js';
import {
  renderShareMovieHtml,
  renderShareNotFoundHtml,
  renderShareShowtimeHtml,
  type ShareMovieData,
  type ShareShowtimeData,
} from '../ssr/share-template.js';

export type MovieShareResolver = (idOrSlug: string) => Promise<ShareMovieData | null>;
export type ShowtimeShareResolver = (showtimeId: string) => Promise<ShareShowtimeData | null>;

export interface ShareRouterOptions {
  spaBaseUrl?: string;
  repository?: ShareRepository;
  findMovie?: MovieShareResolver;
  findShowtime?: ShowtimeShareResolver;
}

function resolveSpaBaseUrl(options?: ShareRouterOptions): string {
  const fromEnv = process.env['CORS_ORIGIN']?.split(',')[0]?.trim();
  return options?.spaBaseUrl ?? (fromEnv || 'http://localhost:5173');
}

function buildCanonicalShareUrl(
  protocol: string,
  host: string,
  kind: 'movies' | 'showtimes',
  identifier: string,
): string {
  const safeProtocol = protocol === 'https' ? 'https' : 'http';
  return `${safeProtocol}://${host}/share/${kind}/${encodeURIComponent(identifier)}`;
}

/**
 * Express 5 SSR router for public share links (/share/movies/:idOrSlug, /share/showtimes/:showtimeId).
 * Returns server-rendered HTML with Open Graph tags and strict XSS escaping.
 */
export function createShareRouter(options?: ShareRouterOptions): Router {
  const router = Router();
  const spaBaseUrl = resolveSpaBaseUrl(options);
  const findMovie: MovieShareResolver =
    options?.findMovie ??
    (options?.repository
      ? (idOrSlug) => options.repository!.findMovieByIdOrSlug(idOrSlug)
      : async () => null);
  const findShowtime: ShowtimeShareResolver =
    options?.findShowtime ??
    (options?.repository
      ? (showtimeId) => options.repository!.findShowtimeById(showtimeId)
      : async () => null);

  router.get('/movies/:idOrSlug', async (req, res, next) => {
    try {
      const idOrSlug = req.params.idOrSlug ?? '';
      const movie = await findMovie(idOrSlug);

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (!movie) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(404).send(renderShareNotFoundHtml(idOrSlug, spaBaseUrl, 'movie'));
        return;
      }

      const host = req.get('host') ?? 'localhost:3000';
      const shareUrl = buildCanonicalShareUrl(req.protocol, host, 'movies', movie.slug || movie.id);
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.status(200).send(renderShareMovieHtml(movie, { spaBaseUrl, shareUrl }));
    } catch (error) {
      next(error);
    }
  });

  router.get('/showtimes/:showtimeId', async (req, res, next) => {
    try {
      const showtimeId = req.params.showtimeId ?? '';
      const showtime = await findShowtime(showtimeId);

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (!showtime) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(404).send(renderShareNotFoundHtml(showtimeId, spaBaseUrl, 'showtime'));
        return;
      }

      const host = req.get('host') ?? 'localhost:3000';
      const shareUrl = buildCanonicalShareUrl(req.protocol, host, 'showtimes', showtime.id);
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.status(200).send(renderShareShowtimeHtml(showtime, { spaBaseUrl, shareUrl }));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
