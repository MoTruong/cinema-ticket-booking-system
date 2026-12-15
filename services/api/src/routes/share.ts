import { Router, type Request, type Response } from 'express';
import { normalizePublicHttpBaseUrl } from '../config/env.js';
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
  publicBaseUrl?: string;
  repository?: ShareRepository;
  findMovie?: MovieShareResolver;
  findShowtime?: ShowtimeShareResolver;
}

function resolveSpaBaseUrl(options?: ShareRouterOptions): string {
  const fromEnv = process.env['CORS_ORIGIN']?.split(',')[0]?.trim();
  return options?.spaBaseUrl ?? (fromEnv || 'http://localhost:5173');
}

function resolveOptionalPublicBaseUrl(raw?: string): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  return normalizePublicHttpBaseUrl(trimmed, 'Invalid ShareRouterOptions.publicBaseUrl');
}

function resolveShareCanonicalMeta(
  protocol: string,
  host: string | undefined,
  configuredPublicBaseUrl: string | undefined,
  kind: 'movies' | 'showtimes',
  identifier: string,
): { shareUrl: string; cacheControl: string; varyHost: boolean } {
  const encodedIdentifier = encodeURIComponent(identifier);
  if (configuredPublicBaseUrl !== undefined) {
    return {
      shareUrl: `${configuredPublicBaseUrl}/share/${kind}/${encodedIdentifier}`,
      cacheControl: 'public, max-age=60',
      varyHost: false,
    };
  }

  // Without API_PUBLIC_URL, host comes from request headers; forbid shared proxy caching across hosts.
  const safeProtocol = protocol === 'https' ? 'https' : 'http';
  const safeHost = host ?? 'localhost:3000';
  return {
    shareUrl: `${safeProtocol}://${safeHost}/share/${kind}/${encodedIdentifier}`,
    cacheControl: 'private, max-age=60',
    varyHost: true,
  };
}

function applyCanonicalShareHeaders(
  req: Request,
  res: Response,
  configuredPublicBaseUrl: string | undefined,
  kind: 'movies' | 'showtimes',
  identifier: string,
): string {
  const canonical = resolveShareCanonicalMeta(
    req.protocol,
    req.get('host'),
    configuredPublicBaseUrl,
    kind,
    identifier,
  );
  if (canonical.varyHost) {
    res.vary('Host');
  }
  res.setHeader('Cache-Control', canonical.cacheControl);
  return canonical.shareUrl;
}

/**
 * Express 5 SSR router for public share links (/share/movies/:idOrSlug, /share/showtimes/:showtimeId).
 * Returns server-rendered HTML with Open Graph tags and strict XSS escaping.
 */
export function createShareRouter(options?: ShareRouterOptions): Router {
  const router = Router();
  const spaBaseUrl = resolveSpaBaseUrl(options);
  const configuredPublicBaseUrl = resolveOptionalPublicBaseUrl(options?.publicBaseUrl);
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

      const shareUrl = applyCanonicalShareHeaders(
        req,
        res,
        configuredPublicBaseUrl,
        'movies',
        movie.slug || movie.id,
      );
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

      const shareUrl = applyCanonicalShareHeaders(
        req,
        res,
        configuredPublicBaseUrl,
        'showtimes',
        showtime.id,
      );
      res.status(200).send(renderShareShowtimeHtml(showtime, { spaBaseUrl, shareUrl }));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
