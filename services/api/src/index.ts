export * from './auth/index.js';
export * from './middlewares/index.js';

export { API_SERVICE_VERSION, createApp, type CreateAppOptions } from './app.js';
export {
  LOG_LEVEL_VALUES,
  NODE_ENV_VALUES,
  parseApiEnv,
  type ApiEnv,
  type LogLevel,
  type NodeEnv,
  type TrustProxySetting,
} from './config/env.js';
export {
  buildDefaultOpenApiDocument,
  createDocsRouter,
  loadOpenApiDocument,
  type BuildDefaultOpenApiOptions,
  type OpenApiDocument,
} from './docs/openapi.js';
export { createCorsMiddleware } from './lib/cors.js';
export {
  AppError,
  createErrorHandler,
  getRequestId,
  notFoundHandler,
  type ApiErrorResponse,
} from './lib/errors.js';
export {
  API_SERVICE_NAME,
  LOG_REDACT_PATHS,
  REQUEST_ID_HEADER,
  createHttpLoggerMiddleware,
  createLogger,
  resolveRequestId,
  type CreateLoggerOptions,
} from './lib/logger.js';
export {
  createGlobalRateLimiter,
  createSecurityHeadersMiddleware,
  type GlobalRateLimiterOptions,
} from './lib/security.js';
export {
  createHealthRouter,
  type CreateHealthRouterOptions,
  type HealthDatabase,
  type HealthStatusResponse,
} from './routes/health.js';
export { startServer, type StartedApiServer } from './server.js';
