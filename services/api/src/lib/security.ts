import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { getRequestId } from './errors.js';

export interface GlobalRateLimiterOptions {
  windowMs: number;
  max: number;
}

export interface RouteRateLimiterOptions {
  windowMs: number;
  max: number;
  code?: string;
  message?: string;
  noStore?: boolean;
}

/**
 * Apply Helmet security headers, using a Swagger-UI-compatible CSP under /docs
 * and strict API CSP everywhere else.
 */
export function createSecurityHeadersMiddleware(): RequestHandler {
  const apiHelmet = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    hsts: {
      maxAge: 31_536_000,
      includeSubDomains: true,
    },
    noSniff: true,
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
  });

  const docsHelmet = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    hsts: {
      maxAge: 31_536_000,
      includeSubDomains: true,
    },
    noSniff: true,
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
  });

  const shareHelmet = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'none'"],
        styleSrc: ["'unsafe-inline'"],
        imgSrc: ["'self'", 'https:', 'http:'],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    hsts: {
      maxAge: 31_536_000,
      includeSubDomains: true,
    },
    noSniff: true,
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
  });

  return (req, res, next) => {
    if (req.path === '/docs' || req.path.startsWith('/docs/')) {
      docsHelmet(req, res, next);
      return;
    }
    if (req.path === '/share' || req.path.startsWith('/share/')) {
      shareHelmet(req, res, next);
      return;
    }
    apiHelmet(req, res, next);
  };
}

/**
 * Create a global rate-limiter middleware (excluding /health probes).
 */
export function createGlobalRateLimiter(options: GlobalRateLimiterOptions): RequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: (req) => req.path === '/health',
    handler: (req, res) => {
      const requestId = getRequestId(req, res);
      res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests, please try again later',
        },
        ...(requestId !== undefined ? { requestId } : {}),
      });
    },
  });
}

/**
 * Create a route-level rate-limiter middleware for sensitive endpoints (login, forgot-password, etc.).
 */
export function createRouteRateLimiter(options: RouteRateLimiterOptions): RequestHandler {
  const code = options.code ?? 'RATE_LIMIT_EXCEEDED';
  const message = options.message ?? 'Too many requests, please try again later';
  const shouldSetNoStore = options.noStore !== false;

  return rateLimit({
    windowMs: options.windowMs,
    limit: options.max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      if (shouldSetNoStore) {
        res.setHeader('Cache-Control', 'no-store');
      }
      const requestId = getRequestId(req, res);
      res.status(429).json({
        error: { code, message },
        ...(requestId !== undefined ? { requestId } : {}),
      });
    },
  });
}
