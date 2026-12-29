import type { RequestHandler, Response } from 'express';
import type { AuthConfig } from '../auth/config.js';
import { extractBearerToken, verifyAccessToken } from '../auth/jwt.js';
import { AuthError } from '../auth/types.js';
import { AppError } from '../lib/errors.js';

export interface AuthenticateOptions {
  optional?: boolean;
}

function sendAuthError(res: Response, err: AuthError): void {
  res.setHeader('Cache-Control', 'no-store');
  res.status(err.statusCode).json(err.toResponseBody());
}

/**
 * Verify JWT access tokens from the Authorization: Bearer header and populate req.auth.
 * When optional is true, requests without an Authorization header pass through as guest.
 */
export function createAuthenticateMiddleware(
  config: AuthConfig,
  options?: AuthenticateOptions,
): RequestHandler {
  const isOptional = options?.optional === true;

  return async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (authHeader === undefined || authHeader.trim().length === 0) {
      if (isOptional) {
        req.auth = undefined;
        next();
        return;
      }
      sendAuthError(res, new AuthError(401, 'AUTH_MISSING_TOKEN', 'Authentication required'));
      return;
    }

    const token = extractBearerToken(authHeader);
    if (!token) {
      sendAuthError(res, new AuthError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token'));
      return;
    }

    try {
      const principal = await verifyAccessToken(token, config);
      res.setHeader('Cache-Control', 'no-store');
      req.auth = principal;
      next();
    } catch (err) {
      if (err instanceof AuthError) {
        sendAuthError(res, err);
        return;
      }
      next(err);
    }
  };
}

/**
 * Create a mandatory auth middleware that fails with 500 AUTH_NOT_CONFIGURED when authConfig is omitted.
 */
export function createRequireAuthMiddleware(authConfig?: AuthConfig): RequestHandler {
  if (authConfig) {
    return createAuthenticateMiddleware(authConfig);
  }
  return (_req, _res, next) => {
    next(new AppError(500, 'AUTH_NOT_CONFIGURED', 'Authentication configuration is missing'));
  };
}
