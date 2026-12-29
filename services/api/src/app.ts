import compression from 'compression';
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type { Knex } from 'knex';
import type { Logger } from 'pino';
import type { AuthConfig } from './auth/config.js';
import { createKnexAuthRepository, type AuthRepository } from './auth/repository.js';
import {
  DEFAULT_AUTH_LOGIN_RATE_LIMIT_MAX,
  DEFAULT_AUTH_LOGIN_RATE_LIMIT_WINDOW_MS,
  type ApiEnv,
  type BookingPolicyConfig,
  type SeatHoldPolicyConfig,
} from './config/env.js';
import { createDocsRouter, loadOpenApiDocument, type OpenApiDocument } from './docs/openapi.js';
import { deriveGuestManageSigningKey } from './lib/booking-helpers.js';
import { createCorsMiddleware } from './lib/cors.js';
import { createErrorHandler, notFoundHandler } from './lib/errors.js';
import { API_SERVICE_NAME, createHttpLoggerMiddleware, createLogger } from './lib/logger.js';
import type { NotificationClient } from './lib/notification-client.js';
import type { PaymentClient } from './lib/payment-client.js';
import type { PaymentWebhookConfig } from './lib/payment-webhook.js';
import { createGlobalRateLimiter, createSecurityHeadersMiddleware } from './lib/security.js';
import { createKnexBookingsRepository, type BookingsRepository } from './repositories/bookings.js';
import {
  createKnexAdminCatalogRepository,
  createKnexPublicCatalogRepositories,
  createKnexReportsRepository,
  createKnexShareRepository,
  type AdminCatalogRepository,
  type PublicCatalogRepositories,
  type ReportsRepository,
  type ShareRepository,
} from './repositories/index.js';
import {
  createKnexSeatHoldsShowtimesRepository,
  type SeatHoldsShowtimesRepository,
} from './repositories/seat-holds-showtimes.js';
import { createAdminCatalogRouter } from './routes/admin-catalog.js';
import { createAdminUsersRouter } from './routes/admin-users.js';
import { createAuthRouter, type AuthRateLimitConfig } from './routes/auth.js';
import { createBookingsRouter } from './routes/bookings.js';
import { createHealthRouter, type HealthDatabase } from './routes/health.js';
import { createPublicCatalogRouter } from './routes/public-catalog.js';
import { createReportsRouter } from './routes/reports.js';
import { createSeatHoldsRouter } from './routes/seat-holds.js';
import { createShareRouter } from './routes/share.js';
import { createShowtimeOpsRouter } from './routes/showtime-ops.js';
import { createTicketsRouter } from './routes/tickets.js';
import { createWebhooksRouter } from './routes/webhooks.js';

export const API_SERVICE_VERSION = '0.1.0';

export interface CreateAppOptions {
  env: ApiEnv;
  logger?: Logger;
  database?: Knex | HealthDatabase;
  authConfig?: AuthConfig;
  authRepository?: AuthRepository;
  notificationClient?: NotificationClient;
  authRateLimits?: AuthRateLimitConfig;
  authBcryptRounds?: number;
  authClock?: () => Date;
  catalogRepositories?: PublicCatalogRepositories;
  adminCatalogRepository?: AdminCatalogRepository;
  shareRepository?: ShareRepository;
  seatHoldsShowtimesRepo?: SeatHoldsShowtimesRepository;
  seatHoldPolicy?: SeatHoldPolicyConfig;
  bookingsRepo?: BookingsRepository;
  bookingPolicy?: Partial<BookingPolicyConfig>;
  bookingClock?: () => Date;
  guestManageTokenSecret?: string | Uint8Array;
  reportsRepo?: ReportsRepository;
  paymentClient?: PaymentClient;
  paymentWebhookConfig?: PaymentWebhookConfig;
  openApiDocument?: OpenApiDocument;
  registerRoutes?: (app: Express) => void;
}

function isKnexClient(database: Knex | HealthDatabase): database is Knex {
  return (
    typeof database === 'function' && 'select' in database && typeof database.select === 'function'
  );
}

/**
 * Create and configure the Express 5 API application with security, logging,
 * OpenAPI Swagger UI (/docs), /health, and global error handling.
 */
export function createApp(options: CreateAppOptions): Express {
  const { env } = options;
  const logger = options.logger ?? createLogger({ level: env.logLevel });
  const spec = options.openApiDocument ?? loadOpenApiDocument(env.openApiSpecPath);

  const app = express();

  app.disable('x-powered-by');
  if (env.trustProxy !== false) {
    app.set('trust proxy', env.trustProxy);
  }

  app.use(createHttpLoggerMiddleware(logger));
  app.use(createSecurityHeadersMiddleware());
  app.use(compression());
  app.use(createCorsMiddleware(env.corsOrigins));
  app.use(cookieParser());
  app.use(
    express.json({
      limit: env.jsonBodyLimit,
      verify: (req, _res, buf) => {
        (req as express.Request).rawBody = Buffer.from(buf);
      },
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: env.jsonBodyLimit }));
  app.use(
    createGlobalRateLimiter({
      windowMs: env.rateLimitWindowMs,
      max: env.rateLimitMax,
    }),
  );

  app.use(
    '/health',
    createHealthRouter({
      ...(options.database !== undefined ? { database: options.database } : {}),
      serviceName: API_SERVICE_NAME,
      version: API_SERVICE_VERSION,
    }),
  );

  app.use('/docs', createDocsRouter(spec));

  const shareRepository =
    options.shareRepository ??
    (options.database && isKnexClient(options.database)
      ? createKnexShareRepository(options.database)
      : undefined);

  app.use(
    '/share',
    createShareRouter({
      ...(env.corsOrigins[0] ? { spaBaseUrl: env.corsOrigins[0] } : {}),
      ...(env.apiPublicUrl ? { publicBaseUrl: env.apiPublicUrl } : {}),
      ...(shareRepository ? { repository: shareRepository } : {}),
    }),
  );

  const authRepository =
    options.authRepository ??
    (options.database && isKnexClient(options.database)
      ? createKnexAuthRepository(options.database)
      : undefined);

  if (options.authConfig && authRepository) {
    const effectiveAuthRateLimits: AuthRateLimitConfig =
      options.authRateLimits?.login !== undefined
        ? options.authRateLimits
        : {
            ...options.authRateLimits,
            login: {
              windowMs: DEFAULT_AUTH_LOGIN_RATE_LIMIT_WINDOW_MS,
              max:
                env.nodeEnv === 'test'
                  ? env.authLoginRateLimitMax
                  : DEFAULT_AUTH_LOGIN_RATE_LIMIT_MAX,
            },
          };

    app.use(
      '/api/v1/auth',
      createAuthRouter({
        authConfig: options.authConfig,
        repository: authRepository,
        notificationClient: options.notificationClient,
        logger,
        spaBaseUrl: env.corsOrigins[0] ?? 'http://localhost:5173',
        rateLimits: effectiveAuthRateLimits,
        bcryptRounds: options.authBcryptRounds,
        now: options.authClock,
      }),
    );
    app.use(
      '/api/v1/users',
      createAdminUsersRouter({
        authConfig: options.authConfig,
        repository: authRepository,
        ...(options.authBcryptRounds !== undefined
          ? { bcryptRounds: options.authBcryptRounds }
          : {}),
        ...(options.authClock !== undefined ? { now: options.authClock } : {}),
      }),
    );
  }

  const catalogRepositories =
    options.catalogRepositories ??
    (options.database && isKnexClient(options.database)
      ? createKnexPublicCatalogRepositories(options.database)
      : undefined);

  if (catalogRepositories) {
    app.use('/api/v1', createPublicCatalogRouter(catalogRepositories));
  }

  const adminCatalogRepository =
    options.adminCatalogRepository ??
    (options.database && isKnexClient(options.database)
      ? createKnexAdminCatalogRepository(options.database)
      : undefined);

  if (adminCatalogRepository && options.authConfig) {
    app.use('/api/v1', createAdminCatalogRouter(adminCatalogRepository, options.authConfig));
  }

  const seatHoldsShowtimesRepo =
    options.seatHoldsShowtimesRepo ??
    (options.database && isKnexClient(options.database)
      ? createKnexSeatHoldsShowtimesRepository(options.database, options.seatHoldPolicy)
      : undefined);

  if (seatHoldsShowtimesRepo) {
    app.use(
      '/api/v1/showtimes',
      createShowtimeOpsRouter(seatHoldsShowtimesRepo, {
        ...(options.authConfig ? { authConfig: options.authConfig } : {}),
      }),
    );
    app.use(
      '/api/v1/seat-holds',
      createSeatHoldsRouter(seatHoldsShowtimesRepo, {
        ...(options.authConfig ? { authConfig: options.authConfig } : {}),
        ...(options.seatHoldPolicy
          ? {
              rateLimitWindowMs: options.seatHoldPolicy.rateLimitWindowMs,
              rateLimitMax: options.seatHoldPolicy.rateLimitMax,
            }
          : {}),
      }),
    );
  }

  const rawGuestManageSecret =
    options.guestManageTokenSecret ??
    options.bookingPolicy?.guestManageTokenSecret ??
    options.authConfig?.jwtSecret ??
    options.paymentWebhookConfig?.secret;
  const guestManageSigningKey = rawGuestManageSecret
    ? deriveGuestManageSigningKey(rawGuestManageSecret)
    : undefined;

  const bookingsRepo =
    options.bookingsRepo ??
    (options.database && isKnexClient(options.database)
      ? createKnexBookingsRepository(
          options.database,
          options.bookingPolicy,
          options.bookingClock,
          guestManageSigningKey ? { guestManageSigningKey } : {},
        )
      : undefined);

  if (bookingsRepo) {
    app.use(
      '/api/v1/bookings',
      createBookingsRouter(bookingsRepo, {
        logger,
        ...(options.authConfig ? { authConfig: options.authConfig } : {}),
        ...(options.paymentClient ? { paymentClient: options.paymentClient } : {}),
        ...(options.notificationClient ? { notificationClient: options.notificationClient } : {}),
        ...(options.bookingPolicy ? { bookingPolicy: options.bookingPolicy } : {}),
      }),
    );

    app.use(
      '/api/v1/tickets',
      createTicketsRouter(bookingsRepo, {
        ...(options.authConfig ? { authConfig: options.authConfig } : {}),
        ...(options.bookingPolicy ? { bookingPolicy: options.bookingPolicy } : {}),
      }),
    );

    if (options.paymentWebhookConfig) {
      app.use(
        '/api/v1/internal/webhooks',
        createWebhooksRouter(bookingsRepo, {
          webhookConfig: options.paymentWebhookConfig,
          spaBaseUrl: env.corsOrigins[0] ?? 'http://localhost:5173',
          logger,
          ...(options.notificationClient ? { notificationClient: options.notificationClient } : {}),
          ...(options.paymentClient ? { paymentClient: options.paymentClient } : {}),
        }),
      );
    }
  }

  const reportsRepo =
    options.reportsRepo ??
    (options.database && isKnexClient(options.database)
      ? createKnexReportsRepository(options.database)
      : undefined);

  if (reportsRepo) {
    app.use(
      '/api/v1/reports',
      createReportsRouter(reportsRepo, {
        ...(options.authConfig ? { authConfig: options.authConfig } : {}),
      }),
    );
  }

  options.registerRoutes?.(app);

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
