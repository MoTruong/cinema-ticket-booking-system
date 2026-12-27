import {
  ChangePasswordRequestSchema,
  ForgotPasswordRequestSchema,
  LoginRequestSchema,
  RegisterRequestSchema,
  ResetPasswordRequestSchema,
  UpdateProfileRequestSchema,
  VerifyEmailRequestSchema,
} from '@ctbs/shared';
import { Router, type Request } from 'express';
import type { Logger } from 'pino';
import {
  buildClearRefreshCookieOptions,
  buildRefreshCookieOptions,
  type AuthConfig,
} from '../auth/config.js';
import type { AuthRepository } from '../auth/repository.js';
import { createAuthService } from '../auth/service.js';
import { AuthError } from '../auth/types.js';
import {
  DEFAULT_AUTH_LOGIN_RATE_LIMIT_MAX,
  DEFAULT_AUTH_LOGIN_RATE_LIMIT_WINDOW_MS,
} from '../config/env.js';
import { AppError, getRequestId } from '../lib/errors.js';
import type { NotificationClient } from '../lib/notification-client.js';
import { createRouteRateLimiter } from '../lib/security.js';
import { parseWithSchema } from '../lib/validation.js';
import { createAuthenticateMiddleware } from '../middlewares/authenticate.js';
import { createVerifyCookieOriginMiddleware } from '../middlewares/verify-cookie-origin.js';

export interface RateLimitRuleConfig {
  windowMs: number;
  max: number;
}

export interface AuthRateLimitConfig {
  register?: RateLimitRuleConfig;
  verifyEmail?: RateLimitRuleConfig;
  login?: RateLimitRuleConfig;
  refresh?: RateLimitRuleConfig;
  forgotPassword?: RateLimitRuleConfig;
  resetPassword?: RateLimitRuleConfig;
}

export interface CreateAuthRouterOptions {
  authConfig: AuthConfig;
  repository: AuthRepository;
  notificationClient?: NotificationClient;
  logger: Logger;
  spaBaseUrl: string;
  rateLimits?: AuthRateLimitConfig;
  bcryptRounds?: number;
  now?: () => Date;
}

const DEFAULT_RATE_LIMITS: Required<AuthRateLimitConfig> = {
  register: { windowMs: 15 * 60 * 1000, max: 10 },
  verifyEmail: { windowMs: 15 * 60 * 1000, max: 20 },
  login: {
    windowMs: DEFAULT_AUTH_LOGIN_RATE_LIMIT_WINDOW_MS,
    max: DEFAULT_AUTH_LOGIN_RATE_LIMIT_MAX,
  },
  refresh: { windowMs: 15 * 60 * 1000, max: 60 },
  forgotPassword: { windowMs: 15 * 60 * 1000, max: 5 },
  resetPassword: { windowMs: 15 * 60 * 1000, max: 10 },
};

function getClientMeta(req: Request): { userAgent: string | null; ipAddress: string | null } {
  const rawUa = req.get('user-agent');
  return {
    userAgent: typeof rawUa === 'string' && rawUa.trim().length > 0 ? rawUa : null,
    ipAddress: typeof req.ip === 'string' && req.ip.trim().length > 0 ? req.ip : null,
  };
}

function getRefreshCookieValue(req: Request, cookieName: string): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const raw = cookies?.[cookieName];
  return typeof raw === 'string' ? raw : undefined;
}

/**
 * Create the Express 5 router for /api/v1/auth endpoints with strict Cache-Control: no-store,
 * Origin CSRF verification on cookie endpoints, and route-level rate limiting.
 */
export function createAuthRouter(options: CreateAuthRouterOptions): Router {
  const { authConfig, repository, notificationClient, logger, spaBaseUrl } = options;
  const authService = createAuthService({
    authConfig,
    repository,
    notificationClient,
    logger,
    spaBaseUrl,
    bcryptRounds: options.bcryptRounds,
    now: options.now,
  });

  const router = Router();
  const authenticate = createAuthenticateMiddleware(authConfig);
  const verifyCookieOrigin = createVerifyCookieOriginMiddleware(authConfig.allowedOrigins);

  const registerLimiter = createRouteRateLimiter(
    options.rateLimits?.register ?? DEFAULT_RATE_LIMITS.register,
  );
  const verifyEmailLimiter = createRouteRateLimiter(
    options.rateLimits?.verifyEmail ?? DEFAULT_RATE_LIMITS.verifyEmail,
  );
  const loginLimiter = createRouteRateLimiter(
    options.rateLimits?.login ?? DEFAULT_RATE_LIMITS.login,
  );
  const refreshLimiter = createRouteRateLimiter(
    options.rateLimits?.refresh ?? DEFAULT_RATE_LIMITS.refresh,
  );
  const forgotPasswordLimiter = createRouteRateLimiter(
    options.rateLimits?.forgotPassword ?? DEFAULT_RATE_LIMITS.forgotPassword,
  );
  const resetPasswordLimiter = createRouteRateLimiter(
    options.rateLimits?.resetPassword ?? DEFAULT_RATE_LIMITS.resetPassword,
  );

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.post('/register', registerLimiter, async (req, res, next) => {
    try {
      const payload = parseWithSchema(RegisterRequestSchema, req.body);
      const requestId = getRequestId(req, res);
      const result = await authService.register(payload, {
        ...(requestId !== undefined ? { requestId } : {}),
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/verify-email', verifyEmailLimiter, async (req, res, next) => {
    try {
      const payload = parseWithSchema(VerifyEmailRequestSchema, req.body);
      const result = await authService.verifyEmail(payload);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', loginLimiter, async (req, res, next) => {
    try {
      const payload = parseWithSchema(LoginRequestSchema, req.body);
      const session = await authService.login(payload, getClientMeta(req));
      res.cookie(
        authConfig.cookieName,
        session.refreshToken,
        buildRefreshCookieOptions(authConfig),
      );
      res.status(200).json(session.response);
    } catch (err) {
      next(err);
    }
  });

  router.post('/refresh', verifyCookieOrigin, refreshLimiter, async (req, res, next) => {
    try {
      const rawRefreshToken = getRefreshCookieValue(req, authConfig.cookieName);
      const session = await authService.refresh(rawRefreshToken, getClientMeta(req));
      res.cookie(
        authConfig.cookieName,
        session.refreshToken,
        buildRefreshCookieOptions(authConfig),
      );
      res.status(200).json(session.response);
    } catch (err) {
      if (err instanceof AuthError || (err instanceof AppError && err.statusCode === 401)) {
        res.clearCookie(authConfig.cookieName, buildClearRefreshCookieOptions(authConfig));
      }
      next(err);
    }
  });

  router.post('/logout', verifyCookieOrigin, async (req, res, next) => {
    try {
      const rawRefreshToken = getRefreshCookieValue(req, authConfig.cookieName);
      const result = await authService.logout(rawRefreshToken);
      res.clearCookie(authConfig.cookieName, buildClearRefreshCookieOptions(authConfig));
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/forgot-password', forgotPasswordLimiter, async (req, res, next) => {
    try {
      const payload = parseWithSchema(ForgotPasswordRequestSchema, req.body);
      const requestId = getRequestId(req, res);
      const result = await authService.forgotPassword(payload, {
        ...(requestId !== undefined ? { requestId } : {}),
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/reset-password', resetPasswordLimiter, async (req, res, next) => {
    try {
      const payload = parseWithSchema(ResetPasswordRequestSchema, req.body);
      const result = await authService.resetPassword(payload);
      res.clearCookie(authConfig.cookieName, buildClearRefreshCookieOptions(authConfig));
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', authenticate, async (req, res, next) => {
    try {
      if (!req.auth) {
        throw new AuthError(401, 'AUTH_MISSING_TOKEN', 'Authentication required');
      }
      const user = await authService.getProfile(req.auth.userId);
      res.status(200).json(user);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/me', authenticate, async (req, res, next) => {
    try {
      if (!req.auth) {
        throw new AuthError(401, 'AUTH_MISSING_TOKEN', 'Authentication required');
      }
      const payload = parseWithSchema(UpdateProfileRequestSchema, req.body);
      const user = await authService.updateProfile(req.auth.userId, payload);
      res.status(200).json(user);
    } catch (err) {
      next(err);
    }
  });

  router.post('/change-password', authenticate, async (req, res, next) => {
    try {
      if (!req.auth) {
        throw new AuthError(401, 'AUTH_MISSING_TOKEN', 'Authentication required');
      }
      const payload = parseWithSchema(ChangePasswordRequestSchema, req.body);
      const result = await authService.changePassword(req.auth.userId, payload);
      res.clearCookie(authConfig.cookieName, buildClearRefreshCookieOptions(authConfig));
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
