import cors from 'cors';
import type { RequestHandler } from 'express';

/**
 * Build a strict CORS middleware with an explicit origin allowlist and credentials support.
 */
export function createCorsMiddleware(allowedOrigins: readonly string[]): RequestHandler {
  if (allowedOrigins.length === 0) {
    throw new Error('CORS configuration requires at least one explicit allowed origin');
  }

  for (const origin of allowedOrigins) {
    if (origin.includes('*')) {
      throw new Error('Wildcard "*" is forbidden in CORS allowlist when credentials are enabled');
    }
  }

  const allowSet = new Set(allowedOrigins);

  return cors({
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }
      callback(null, allowSet.has(origin));
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'RateLimit', 'RateLimit-Policy'],
    maxAge: 600,
  });
}
