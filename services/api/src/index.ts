export * from './auth/index.js';
export * from './middlewares/index.js';

export { API_SERVICE_VERSION, createApp, type CreateAppOptions } from './app.js';
export {
  DEFAULT_AUTH_LOGIN_RATE_LIMIT_MAX,
  DEFAULT_AUTH_LOGIN_RATE_LIMIT_WINDOW_MS,
  DEFAULT_BOOKING_EXPIRATION_SWEEP_INTERVAL_MS,
  LOG_LEVEL_VALUES,
  NODE_ENV_VALUES,
  parseApiEnv,
  parseBookingPolicy,
  parseSeatHoldPolicy,
  type ApiEnv,
  type BookingPolicyConfig,
  type LogLevel,
  type NodeEnv,
  type SeatHoldPolicyConfig,
  type TrustProxySetting,
} from './config/env.js';
export {
  buildDefaultOpenApiDocument,
  createDocsRouter,
  loadOpenApiDocument,
  type BuildDefaultOpenApiOptions,
  type OpenApiDocument,
} from './docs/openapi.js';
export {
  DEFAULT_BOOKING_EXPIRATION_SWEEP_BATCH_SIZE,
  MAX_BOOKING_EXPIRATION_SWEEP_BATCHES_PER_TICK,
  startBookingExpirationSweeper,
  type BookingExpirationSweeper,
  type BookingExpirationSweeperOptions,
} from './lib/booking-expiration-sweeper.js';
export {
  buildGuestManageUrl,
  DEFAULT_CANCEL_MIN_HOURS_BEFORE_SHOWTIME,
  DEFAULT_CHECK_IN_OPEN_MINUTES_BEFORE_SHOWTIME,
  DEFAULT_GUEST_MANAGE_GRACE_HOURS_AFTER_SHOWTIME,
  DEFAULT_GUEST_MANAGE_MIN_TTL_HOURS,
  deriveGuestManageSigningKey,
  evaluateBookingCancellationPolicy,
  evaluateTicketCheckInPolicy,
  generateBookingCode,
  generateGuestManageToken,
  generateTicketQrCode,
  hashGuestManageToken,
  issueSignedGuestManageToken,
  maskCustomerEmail,
  maskCustomerName,
  maskCustomerPhone,
  verifyGuestAccessToken,
  verifyGuestManageToken,
  verifySignedGuestManageToken,
  type BookingCancellationDecision,
  type EvaluateBookingCancellationInput,
  type EvaluateTicketCheckInInput,
  type GeneratedGuestManageToken,
  type IssuedSignedGuestManageToken,
  type IssueSignedGuestManageTokenInput,
  type TicketCheckInDecision,
  type VerifyGuestAccessTokenInput,
  type VerifySignedGuestManageTokenInput,
} from './lib/booking-helpers.js';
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
  createHttpNotificationClient,
  DEFAULT_NOTIFICATION_SCOPE,
  DEFAULT_NOTIFICATION_SEND_PATH,
  DEFAULT_NOTIFICATION_TIMEOUT_MS,
  DEFAULT_SERVICE_TOKEN_AUDIENCE,
  DEFAULT_SERVICE_TOKEN_ISSUER,
  DEFAULT_SERVICE_TOKEN_TTL_SECONDS,
  loadNotificationClientConfig,
  loadServicePrivateKey,
  MAX_SERVICE_TOKEN_TTL_SECONDS,
  signServiceToken,
  type NotificationClient,
  type NotificationClientConfig,
  type NotificationSendOptions,
} from './lib/notification-client.js';
export {
  validateSeatSelection,
  type SeatLayoutNode,
  type SeatSelectionViolation,
} from './lib/orphan-seat.js';
export {
  createHttpPaymentClient,
  DEFAULT_PAYMENT_HTTP_TIMEOUT_MS,
  loadPaymentClientConfig,
  MAX_PAYMENT_HTTP_TIMEOUT_MS,
  type CreatedPaymentSessionResult,
  type CreatePaymentSessionInput,
  type PaymentClient,
  type PaymentClientConfig,
} from './lib/payment-client.js';
export {
  DEFAULT_WEBHOOK_MAX_AGE_SECONDS,
  loadPaymentWebhookConfig,
  MAX_WEBHOOK_AGE_SECONDS,
  signPaymentWebhook,
  verifyPaymentWebhookSignature,
  WEBHOOK_HEADERS,
  WEBHOOK_SIGNATURE_VERSION,
  type PaymentWebhookConfig,
  type WebhookSigningInput,
  type WebhookVerificationErrorCode,
  type WebhookVerificationResult,
} from './lib/payment-webhook.js';
export {
  resolveMinShowtimePriceVnd,
  resolveSeatPriceVnd,
  resolveShowtimeSeatPricesVnd,
  type ResolveMinPriceParams,
  type ResolveSeatPriceParams,
  type ResolveShowtimePricesParams,
} from './lib/pricing-resolver.js';
export {
  createGlobalRateLimiter,
  createRouteRateLimiter,
  createSecurityHeadersMiddleware,
  type GlobalRateLimiterOptions,
  type RouteRateLimiterOptions,
} from './lib/security.js';
export {
  assertValidShowtimeStatusTransition,
  canTransitionShowtimeStatus,
  SHOWTIME_STATUS_TRANSITIONS,
} from './lib/showtime-status.js';
export {
  buildPaginationMeta,
  escapeLikePattern,
  toIsoDate,
  toIsoDateTime,
  toNullableIsoDate,
} from './lib/sql.js';
export {
  classifyVnDayType,
  classifyVnTimeSlot,
  getVnDateParts,
  VN_OFFSET_MS,
  VN_TIMEZONE,
  vnDateToUtcRange,
  type UtcDateRange,
  type VnDateParts,
} from './lib/time-slot.js';
export { parseWithSchema } from './lib/validation.js';
export {
  createKnexAdminCatalogRepository,
  createKnexCinemasRepository,
  createKnexMoviesRepository,
  createKnexPublicCatalogRepositories,
  createKnexShareRepository,
  createKnexShowtimesRepository,
  DEFAULT_EXPIRED_BOOKING_SWEEP_BATCH_SIZE,
  expireOverduePendingBookings,
  isUuid,
  MOVIE_SORT_COLUMN_MAP,
  SHOWTIME_SORT_COLUMN_MAP,
  type AdminCatalogRepository,
  type CinemasRepository,
  type ExpireOverduePendingBookingsOptions,
  type ExpirePendingBookingsResult,
  type MoviesRepository,
  type PublicCatalogRepositories,
  type ShareRepository,
  type ShowtimesRepository,
} from './repositories/index.js';
export {
  createKnexBookingsRepository,
  DEFAULT_BOOKING_POLICY,
  type BookingAccessContext,
  type BookingNotificationContext,
  type BookingsRepository,
  type CancelBookingInput,
  type CancelBookingResult,
  type CheckInTicketInput,
  type CreatePendingBookingInput,
  type CreatePendingBookingResult,
  type KnexBookingsRepositoryOptions,
  type ListBookingsInput,
  type ProcessPaymentWebhookResult,
} from './repositories/bookings.js';
export {
  createKnexSeatHoldsShowtimesRepository,
  DEFAULT_SEAT_HOLD_POLICY,
  type CreateShowtimeInput,
  type HoldSeatsInput,
  type SeatHoldsShowtimesRepository,
} from './repositories/seat-holds-showtimes.js';
export { createAdminCatalogRouter } from './routes/admin-catalog.js';
export {
  createAuthRouter,
  type AuthRateLimitConfig,
  type CreateAuthRouterOptions,
  type RateLimitRuleConfig,
} from './routes/auth.js';
export { createBookingsRouter, type BookingsRouterOptions } from './routes/bookings.js';
export { createCinemasRouter } from './routes/cinemas.js';
export {
  createHealthRouter,
  type CreateHealthRouterOptions,
  type HealthDatabase,
  type HealthStatusResponse,
} from './routes/health.js';
export { createGenresRouter, createMoviesRouter } from './routes/movies.js';
export { createPublicCatalogRouter } from './routes/public-catalog.js';
export { createSeatHoldsRouter, type SeatHoldsRouterOptions } from './routes/seat-holds.js';
export {
  createShareRouter,
  type MovieShareResolver,
  type ShareRouterOptions,
  type ShowtimeShareResolver,
} from './routes/share.js';
export { escapeHtml, resolveHttpUrl, sanitizeHttpUrl } from './ssr/escape-html.js';
export {
  formatVnDate,
  formatVnd,
  formatVnTime,
  formatVnWeekday,
  renderShareMovieHtml,
  renderShareNotFoundHtml,
  renderShareShowtimeHtml,
  type ShareMovieData,
  type ShareMovieUpcomingShowtime,
  type ShareRenderOptions,
  type ShareShowtimeData,
} from './ssr/share-template.js';
export { createShowtimeOpsRouter, type ShowtimeOpsRouterOptions } from './routes/showtime-ops.js';
export {
  createConcessionsRouter,
  createPricingRulesRouter,
  createShowtimesRouter,
} from './routes/showtimes.js';
export { createTicketsRouter, type TicketsRouterOptions } from './routes/tickets.js';
export { createWebhooksRouter, type WebhooksRouterOptions } from './routes/webhooks.js';
export { startServer, type StartedApiServer } from './server.js';
