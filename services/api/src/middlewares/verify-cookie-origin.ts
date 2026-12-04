import type { RequestHandler } from 'express';
import { AuthError } from '../auth/types.js';

/**
 * Enforce strict Origin verification on cookie-authenticated endpoints (/auth/refresh, /auth/logout)
 * to mitigate CSRF attacks.
 */
export function createVerifyCookieOriginMiddleware(
  allowedOrigins: readonly string[],
): RequestHandler {
  if (allowedOrigins.length === 0) {
    throw new Error('verifyCookieOrigin middleware requires at least one allowed origin');
  }

  const normalizedSet = new Set<string>();
  for (const entry of allowedOrigins) {
    const trimmed = entry.trim();
    if (trimmed === '*') {
      throw new Error('verifyCookieOrigin middleware forbids wildcard "*" origin');
    }
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(
        `verifyCookieOrigin middleware requires http or https origins, got "${trimmed}"`,
      );
    }
    normalizedSet.add(parsed.origin);
  }

  return (req, res, next) => {
    const originHeader = req.headers.origin;
    if (typeof originHeader !== 'string' || !normalizedSet.has(originHeader)) {
      const err = new AuthError(403, 'AUTH_CSRF_ORIGIN_FORBIDDEN', 'Request origin is not allowed');
      res.setHeader('Cache-Control', 'no-store');
      res.status(err.statusCode).json(err.toResponseBody());
      return;
    }

    next();
  };
}
