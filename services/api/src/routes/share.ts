import { Router } from 'express';
import {
  renderShareMovieHtml,
  renderShareNotFoundHtml,
  type ShareMovieData,
} from '../ssr/share-template.js';

export type MovieShareResolver = (idOrSlug: string) => Promise<ShareMovieData | null>;

export interface ShareRouterOptions {
  spaBaseUrl?: string;
  findMovie?: MovieShareResolver;
}

const DEFAULT_SAMPLE_MOVIES: ShareMovieData[] = [
  {
    id: '44444444-4444-4444-8444-444444444401',
    slug: 'hanh-trinh-ngan-ha',
    title: 'Hành Trình Ngân Hà',
    synopsis:
      'Một phi hành đoàn trẻ dấn thân vào vùng không gian chưa được khám phá để tìm kiếm hành tinh mới cho nhân loại.',
    durationMinutes: 132,
    ageRating: 'T13',
    releaseDate: '2026-11-20',
    director: 'Denis Villeneuve',
    posterUrl: null,
  },
];

const defaultMovieResolver: MovieShareResolver = async (idOrSlug) =>
  DEFAULT_SAMPLE_MOVIES.find((m) => m.id === idOrSlug || m.slug === idOrSlug) ?? null;

/**
 * Express 5 SSR router for public share links (/share/movies/:idOrSlug).
 * Returns server-rendered HTML with Open Graph tags and strict XSS escaping.
 */
export function createShareRouter(options?: ShareRouterOptions): Router {
  const router = Router();
  const spaBaseUrl = options?.spaBaseUrl ?? process.env['CORS_ORIGIN'] ?? 'http://localhost:5173';
  const findMovie = options?.findMovie ?? defaultMovieResolver;

  router.get('/movies/:idOrSlug', async (req, res, next) => {
    try {
      const idOrSlug = req.params.idOrSlug ?? '';
      const movie = await findMovie(idOrSlug);

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (!movie) {
        res.status(404).send(renderShareNotFoundHtml(idOrSlug, spaBaseUrl));
        return;
      }

      const host = req.get('host') ?? 'localhost:3000';
      const shareUrl = `${req.protocol}://${host}${req.originalUrl}`;
      res.status(200).send(renderShareMovieHtml(movie, { spaBaseUrl, shareUrl }));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
