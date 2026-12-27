import { OpenAPIRegistry, type ResponseConfig } from '@asteasolutions/zod-to-openapi';
import {
  AdminUserListQuerySchema,
  AdminUserSchema,
  AuthTokenResponseSchema,
  AuthUserSchema,
  BookingCodeSchema,
  BookingListQuerySchema,
  BookingSchema,
  CancelBookingRequestSchema,
  ChangePasswordRequestSchema,
  CheckInTicketRequestSchema,
  CheckInTicketResponseSchema,
  CinemaListQuerySchema,
  CinemaSchema,
  ConcessionItemSchema,
  CreateAdminUserRequestSchema,
  CreateBookingRequestSchema,
  CreateBookingResponseSchema,
  CreateCinemaRequestSchema,
  CreateConcessionItemRequestSchema,
  CreateGenreRequestSchema,
  CreateMovieRequestSchema,
  CreatePricingRuleRequestSchema,
  CreateScreenRequestSchema,
  CreateShowtimeRequestSchema,
  ErrorResponseSchema,
  ForgotPasswordRequestSchema,
  GenreSchema,
  HealthResponseSchema,
  HoldSeatsRequestSchema,
  HoldSeatsResponseSchema,
  LoginRequestSchema,
  MessageResponseSchema,
  MovieAutocompleteItemSchema,
  MovieAutocompleteQuerySchema,
  MovieListQuerySchema,
  MovieSchema,
  OccupancyReportQuerySchema,
  OccupancyReportResponseSchema,
  PaginatedAdminUsersResponseSchema,
  PaginatedBookingsResponseSchema,
  PaginatedCinemasResponseSchema,
  PaginatedMoviesResponseSchema,
  PaginatedShowtimesResponseSchema,
  PaymentWebhookAckResponseSchema,
  PaymentWebhookPayloadSchema,
  PricingRuleSchema,
  PublicBookingLookupRequestSchema,
  PublicBookingLookupResponseSchema,
  RefreshTokenResponseSchema,
  RegisterRequestSchema,
  ReplaceScreenSeatsRequestSchema,
  ReportQuerySchema,
  ResetPasswordRequestSchema,
  RevenueReportResponseSchema,
  ScreenSchema,
  ScreenSeatsResponseSchema,
  SeatSchema,
  ShowtimeAttendeeListQuerySchema,
  ShowtimeAttendeesResponseSchema,
  ShowtimeDetailSchema,
  ShowtimeListQuerySchema,
  ShowtimeSchema,
  ShowtimeSeatMapResponseSchema,
  UpdateAdminUserRequestSchema,
  UpdateCinemaRequestSchema,
  UpdateMovieRequestSchema,
  UpdateProfileRequestSchema,
  UpdateShowtimeStatusRequestSchema,
  UuidSchema,
  VerifyEmailRequestSchema,
} from '../schemas/index.js';
import { z } from '../zod.js';

function jsonContent<T extends z.ZodType>(schema: T) {
  return {
    'application/json': {
      schema,
    },
  };
}

function errorResponse(description: string): ResponseConfig {
  return {
    description,
    content: jsonContent(ErrorResponseSchema),
  };
}

const PUBLIC_SECURITY: Array<Record<string, string[]>> = [];
const BEARER_SECURITY: Array<Record<string, string[]>> = [{ BearerAuth: [] }];
const REFRESH_COOKIE_SECURITY: Array<Record<string, string[]>> = [{ RefreshCookieAuth: [] }];
const WEBHOOK_HMAC_SECURITY: Array<Record<string, string[]>> = [{ WebhookHmacAuth: [] }];

/**
 * Create and populate an OpenAPI 3.1 registry from shared Zod 4 schemas.
 */
export function createOpenApiRegistry(): OpenAPIRegistry {
  const registry = new OpenAPIRegistry();

  registry.registerComponent('securitySchemes', 'BearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description: '15-minute JWT access token sent via Authorization: Bearer <token>',
  });

  registry.registerComponent('securitySchemes', 'RefreshCookieAuth', {
    type: 'apiKey',
    in: 'cookie',
    name: 'refresh_token',
    description: 'HttpOnly, Secure, SameSite=Strict refresh token cookie',
  });

  registry.registerComponent('securitySchemes', 'WebhookHmacAuth', {
    type: 'apiKey',
    in: 'header',
    name: 'X-Webhook-Signature',
    description:
      'HMAC-SHA256 signature of "v1.<timestamp>.<eventId>.<rawBody>" verified alongside X-Webhook-Timestamp (<= 5 min skew) and X-Webhook-Event-Id (UUID replay protection)',
  });

  // ---------------------------------------------------------------------------
  // System
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'get',
    path: '/health',
    operationId: 'getApiHealth',
    tags: ['System'],
    summary: 'Health check',
    description: 'Verify API process readiness and PostgreSQL connectivity.',
    security: PUBLIC_SECURITY,
    responses: {
      200: {
        description: 'Service is healthy and ready to handle requests.',
        content: jsonContent(HealthResponseSchema),
      },
      429: errorResponse('Rate limit exceeded.'),
      503: {
        description: 'Service dependency (PostgreSQL) is unavailable.',
        content: jsonContent(HealthResponseSchema),
      },
    },
  });

  // ---------------------------------------------------------------------------
  // Auth & Profile
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/register',
    operationId: 'registerCustomer',
    tags: ['Auth'],
    summary: 'Register a customer account',
    description: 'Create a customer account and send an email verification link.',
    security: PUBLIC_SECURITY,
    request: {
      body: { required: true, content: jsonContent(RegisterRequestSchema) },
    },
    responses: {
      201: {
        description: 'Customer registered; verification email queued.',
        content: jsonContent(MessageResponseSchema),
      },
      400: errorResponse('Invalid registration payload.'),
      409: errorResponse('Email is already registered.'),
      429: errorResponse('Too many registration attempts.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/verify-email',
    operationId: 'verifyEmail',
    tags: ['Auth'],
    summary: 'Verify customer email address',
    description: 'Confirm account email using the one-time verification token.',
    security: PUBLIC_SECURITY,
    request: {
      body: { required: true, content: jsonContent(VerifyEmailRequestSchema) },
    },
    responses: {
      200: {
        description: 'Email verified successfully.',
        content: jsonContent(MessageResponseSchema),
      },
      400: errorResponse('Invalid or expired verification token.'),
      429: errorResponse('Too many verification attempts.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/login',
    operationId: 'loginWithPassword',
    tags: ['Auth'],
    summary: 'Sign in with email and password',
    description:
      'Authenticate user credentials, return a 15-minute access token, and set an HttpOnly refresh token cookie.',
    security: PUBLIC_SECURITY,
    request: {
      body: { required: true, content: jsonContent(LoginRequestSchema) },
    },
    responses: {
      200: {
        description: 'Authenticated successfully.',
        content: jsonContent(AuthTokenResponseSchema),
      },
      400: errorResponse('Invalid login payload.'),
      401: errorResponse('Invalid credentials or unverified account.'),
      429: errorResponse('Too many login attempts.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/refresh',
    operationId: 'refreshAccessToken',
    tags: ['Auth'],
    summary: 'Rotate refresh token and issue a new access token',
    description:
      'Validate Origin header and HttpOnly refresh token cookie, rotate token family, and detect reuse.',
    security: REFRESH_COOKIE_SECURITY,
    responses: {
      200: {
        description: 'New access token issued and refresh token rotated.',
        content: jsonContent(RefreshTokenResponseSchema),
      },
      401: errorResponse('Missing, expired, or reused refresh token.'),
      403: errorResponse('Invalid request Origin header.'),
      429: errorResponse('Too many refresh attempts.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/logout',
    operationId: 'logoutSession',
    tags: ['Auth'],
    summary: 'Revoke refresh token and clear session cookie',
    description: 'Validate Origin header, revoke the active refresh token, and clear the cookie.',
    security: REFRESH_COOKIE_SECURITY,
    responses: {
      200: {
        description: 'Logged out successfully.',
        content: jsonContent(MessageResponseSchema),
      },
      403: errorResponse('Invalid request Origin header.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/forgot-password',
    operationId: 'requestPasswordReset',
    tags: ['Auth'],
    summary: 'Request password reset email',
    description: 'Send a one-time password reset token if the email exists.',
    security: PUBLIC_SECURITY,
    request: {
      body: { required: true, content: jsonContent(ForgotPasswordRequestSchema) },
    },
    responses: {
      200: {
        description: 'Generic confirmation returned to avoid account enumeration.',
        content: jsonContent(MessageResponseSchema),
      },
      400: errorResponse('Invalid email format.'),
      429: errorResponse('Too many password reset requests.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/reset-password',
    operationId: 'resetPassword',
    tags: ['Auth'],
    summary: 'Reset password using one-time token',
    description: 'Update user password and revoke all active refresh tokens.',
    security: PUBLIC_SECURITY,
    request: {
      body: { required: true, content: jsonContent(ResetPasswordRequestSchema) },
    },
    responses: {
      200: {
        description: 'Password reset successfully.',
        content: jsonContent(MessageResponseSchema),
      },
      400: errorResponse('Invalid or expired reset token.'),
      429: errorResponse('Too many reset attempts.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/auth/me',
    operationId: 'getCurrentUser',
    tags: ['Auth'],
    summary: 'Get authenticated user profile',
    description: 'Return the profile of the currently authenticated user.',
    security: BEARER_SECURITY,
    responses: {
      200: {
        description: 'Current user profile.',
        content: jsonContent(AuthUserSchema),
      },
      401: errorResponse('Authentication required.'),
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/auth/me',
    operationId: 'updateCurrentUserProfile',
    tags: ['Auth'],
    summary: 'Update authenticated user profile',
    description: 'Update fullName or phone of the authenticated user.',
    security: BEARER_SECURITY,
    request: {
      body: { required: true, content: jsonContent(UpdateProfileRequestSchema) },
    },
    responses: {
      200: {
        description: 'Updated user profile.',
        content: jsonContent(AuthUserSchema),
      },
      400: errorResponse('Invalid profile update payload.'),
      401: errorResponse('Authentication required.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auth/change-password',
    operationId: 'changeCurrentUserPassword',
    tags: ['Auth'],
    summary: 'Change password and revoke active sessions',
    description: 'Verify current password, update password, and revoke all refresh tokens.',
    security: BEARER_SECURITY,
    request: {
      body: { required: true, content: jsonContent(ChangePasswordRequestSchema) },
    },
    responses: {
      200: {
        description: 'Password changed successfully.',
        content: jsonContent(MessageResponseSchema),
      },
      400: errorResponse('Invalid password payload.'),
      401: errorResponse('Current password is incorrect or token missing.'),
    },
  });

  // ---------------------------------------------------------------------------
  // Admin User & RBAC Management
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'get',
    path: '/api/v1/users',
    operationId: 'listUsers',
    tags: ['Auth'],
    summary: 'List users with filters, search, sorting, and pagination (Admin)',
    description:
      'Retrieve paginated user accounts filtered by role, cinemaId, active status, or search keyword.',
    security: BEARER_SECURITY,
    request: {
      query: AdminUserListQuerySchema,
    },
    responses: {
      200: {
        description: 'Paginated list of user accounts.',
        content: jsonContent(PaginatedAdminUsersResponseSchema),
      },
      400: errorResponse('Invalid user list query parameters.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Admin role required.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/users',
    operationId: 'createUser',
    tags: ['Auth'],
    summary: 'Create a user account and assign role/cinema (Admin)',
    description:
      'Create a user account for any role. Staff and manager accounts require an existing cinemaId; customer and admin accounts require cinemaId = null.',
    security: BEARER_SECURITY,
    request: {
      body: { required: true, content: jsonContent(CreateAdminUserRequestSchema) },
    },
    responses: {
      201: {
        description: 'User account created.',
        content: jsonContent(AdminUserSchema),
      },
      400: errorResponse('Invalid user payload or role/cinema scope.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Admin role required.'),
      404: errorResponse('Referenced cinema not found.'),
      409: errorResponse('Email is already registered.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/users/{userId}',
    operationId: 'getUserById',
    tags: ['Auth'],
    summary: 'Get user account details (Admin)',
    description: 'Fetch a single user account and assigned cinema metadata by UUID.',
    security: BEARER_SECURITY,
    request: {
      params: z.object({ userId: UuidSchema }),
    },
    responses: {
      200: {
        description: 'User account details.',
        content: jsonContent(AdminUserSchema),
      },
      400: errorResponse('Invalid userId.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Admin role required.'),
      404: errorResponse('User not found.'),
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/users/{userId}',
    operationId: 'updateUser',
    tags: ['Auth'],
    summary: 'Update user role, cinema assignment, or lock status (Admin)',
    description:
      'Update a user account. Enforces staff/manager cinema scope, prevents admin self-lock or self-demotion, and revokes active refresh tokens when locking.',
    security: BEARER_SECURITY,
    request: {
      params: z.object({ userId: UuidSchema }),
      body: { required: true, content: jsonContent(UpdateAdminUserRequestSchema) },
    },
    responses: {
      200: {
        description: 'User account updated.',
        content: jsonContent(AdminUserSchema),
      },
      400: errorResponse('Invalid user update payload or role/cinema scope.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Admin role required.'),
      404: errorResponse('User or referenced cinema not found.'),
      409: errorResponse('Admin self-lock or self-demotion is forbidden.'),
    },
  });

  // ---------------------------------------------------------------------------
  // Cinemas, Screens & Seats
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'get',
    path: '/api/v1/cinemas',
    operationId: 'listCinemas',
    tags: ['Cinemas'],
    summary: 'List cinemas with pagination and filters',
    description: 'Retrieve a paginated list of cinemas filtered by city, status, or keyword.',
    security: PUBLIC_SECURITY,
    request: {
      query: CinemaListQuerySchema,
    },
    responses: {
      200: {
        description: 'Paginated list of cinemas.',
        content: jsonContent(PaginatedCinemasResponseSchema),
      },
      400: errorResponse('Invalid query parameters.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/cinemas',
    operationId: 'createCinema',
    tags: ['Cinemas'],
    summary: 'Create a cinema (Admin)',
    description: 'Create a new cinema location.',
    security: BEARER_SECURITY,
    request: {
      body: { required: true, content: jsonContent(CreateCinemaRequestSchema) },
    },
    responses: {
      201: {
        description: 'Cinema created.',
        content: jsonContent(CinemaSchema),
      },
      400: errorResponse('Invalid cinema payload.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Admin role required.'),
      409: errorResponse('Cinema slug already exists.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/cinemas/{cinemaId}',
    operationId: 'getCinemaById',
    tags: ['Cinemas'],
    summary: 'Get cinema details',
    description: 'Fetch a single cinema by UUID.',
    security: PUBLIC_SECURITY,
    request: {
      params: z.object({ cinemaId: UuidSchema }),
    },
    responses: {
      200: {
        description: 'Cinema details.',
        content: jsonContent(CinemaSchema),
      },
      400: errorResponse('Invalid cinemaId.'),
      404: errorResponse('Cinema not found.'),
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/cinemas/{cinemaId}',
    operationId: 'updateCinema',
    tags: ['Cinemas'],
    summary: 'Update cinema details (Admin)',
    description: 'Partially update an existing cinema.',
    security: BEARER_SECURITY,
    request: {
      params: z.object({ cinemaId: UuidSchema }),
      body: { required: true, content: jsonContent(UpdateCinemaRequestSchema) },
    },
    responses: {
      200: {
        description: 'Cinema updated.',
        content: jsonContent(CinemaSchema),
      },
      400: errorResponse('Invalid cinema update payload.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Admin role required.'),
      404: errorResponse('Cinema not found.'),
      409: errorResponse('Cinema slug already exists.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/cinemas/{cinemaId}/screens',
    operationId: 'listCinemaScreens',
    tags: ['Cinemas'],
    summary: 'List screens for a cinema',
    description: 'Return all screening rooms belonging to the specified cinema.',
    security: PUBLIC_SECURITY,
    request: {
      params: z.object({ cinemaId: UuidSchema }),
    },
    responses: {
      200: {
        description: 'List of screens in the cinema.',
        content: jsonContent(z.object({ data: z.array(ScreenSchema) })),
      },
      400: errorResponse('Invalid cinemaId.'),
      404: errorResponse('Cinema not found.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/cinemas/{cinemaId}/screens',
    operationId: 'createCinemaScreen',
    tags: ['Cinemas'],
    summary: 'Create a screen in a cinema (Admin)',
    description: 'Add a screening room with supported formats and grid dimensions.',
    security: BEARER_SECURITY,
    request: {
      params: z.object({ cinemaId: UuidSchema }),
      body: { required: true, content: jsonContent(CreateScreenRequestSchema) },
    },
    responses: {
      201: {
        description: 'Screen created.',
        content: jsonContent(ScreenSchema),
      },
      400: errorResponse('Invalid screen payload.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Admin role required.'),
      404: errorResponse('Cinema not found.'),
      409: errorResponse('Screen name already exists in this cinema.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/screens/{screenId}/seats',
    operationId: 'getScreenSeats',
    tags: ['Cinemas'],
    summary: 'Get seat layout for a screen (Admin)',
    description: 'Retrieve screen metadata and its ordered seat layout.',
    security: BEARER_SECURITY,
    request: {
      params: z.object({ screenId: UuidSchema }),
    },
    responses: {
      200: {
        description: 'Screen metadata and ordered seat layout.',
        content: jsonContent(ScreenSeatsResponseSchema),
      },
      400: errorResponse('Invalid screenId.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Admin role required.'),
      404: errorResponse('Screen not found.'),
    },
  });

  registry.registerPath({
    method: 'put',
    path: '/api/v1/screens/{screenId}/seats',
    operationId: 'replaceScreenSeats',
    tags: ['Cinemas'],
    summary: 'Configure seat layout for a screen (Admin)',
    description:
      'Replace or update the seat map layout of a screen, optionally updating rowCount in the same transaction.',
    security: BEARER_SECURITY,
    request: {
      params: z.object({ screenId: UuidSchema }),
      body: { required: true, content: jsonContent(ReplaceScreenSeatsRequestSchema) },
    },
    responses: {
      200: {
        description: 'Updated screen seat layout.',
        content: jsonContent(z.object({ data: z.array(SeatSchema) })),
      },
      400: errorResponse('Invalid seat layout payload.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Admin role required.'),
      404: errorResponse('Screen not found.'),
      409: errorResponse('Cannot replace seats that are already referenced by bookings.'),
    },
  });

  // ---------------------------------------------------------------------------
  // Genres & Movies
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'get',
    path: '/api/v1/genres',
    operationId: 'listGenres',
    tags: ['Movies'],
    summary: 'List movie genres',
    description: 'Retrieve all available movie genres.',
    security: PUBLIC_SECURITY,
    responses: {
      200: {
        description: 'List of genres.',
        content: jsonContent(z.object({ data: z.array(GenreSchema) })),
      },
      429: errorResponse('Rate limit exceeded.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/genres',
    operationId: 'createGenre',
    tags: ['Movies'],
    summary: 'Create a movie genre (Admin)',
    description: 'Create a new genre tag for movies.',
    security: BEARER_SECURITY,
    request: {
      body: { required: true, content: jsonContent(CreateGenreRequestSchema) },
    },
    responses: {
      201: {
        description: 'Genre created.',
        content: jsonContent(GenreSchema),
      },
      400: errorResponse('Invalid genre payload.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Admin role required.'),
      409: errorResponse('Genre name or slug already exists.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/movies',
    operationId: 'listMovies',
    tags: ['Movies'],
    summary: 'List movies with pagination, filters and whitelisted sorting',
    description: 'Retrieve paginated movies filtered by status, genre, or keyword.',
    security: PUBLIC_SECURITY,
    request: {
      query: MovieListQuerySchema,
    },
    responses: {
      200: {
        description: 'Paginated list of movies.',
        content: jsonContent(PaginatedMoviesResponseSchema),
      },
      400: errorResponse('Invalid movie query parameters.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/movies/autocomplete',
    operationId: 'autocompleteMovies',
    tags: ['Movies'],
    summary: 'Autocomplete movie search',
    description: 'Return lightweight movie suggestions matching a search keyword.',
    security: PUBLIC_SECURITY,
    request: {
      query: MovieAutocompleteQuerySchema,
    },
    responses: {
      200: {
        description: 'Matching movie suggestions.',
        content: jsonContent(z.object({ data: z.array(MovieAutocompleteItemSchema) })),
      },
      400: errorResponse('Invalid autocomplete query.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/movies/{movieId}',
    operationId: 'getMovieById',
    tags: ['Movies'],
    summary: 'Get movie details',
    description: 'Retrieve full movie metadata and assigned genres.',
    security: PUBLIC_SECURITY,
    request: {
      params: z.object({ movieId: UuidSchema }),
    },
    responses: {
      200: {
        description: 'Movie details.',
        content: jsonContent(MovieSchema),
      },
      400: errorResponse('Invalid movieId.'),
      404: errorResponse('Movie not found.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/movies',
    operationId: 'createMovie',
    tags: ['Movies'],
    summary: 'Create a movie (Admin)',
    description: 'Create a new movie record and link genres.',
    security: BEARER_SECURITY,
    request: {
      body: { required: true, content: jsonContent(CreateMovieRequestSchema) },
    },
    responses: {
      201: {
        description: 'Movie created.',
        content: jsonContent(MovieSchema),
      },
      400: errorResponse('Invalid movie payload.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Admin role required.'),
      409: errorResponse('Movie slug already exists.'),
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/movies/{movieId}',
    operationId: 'updateMovie',
    tags: ['Movies'],
    summary: 'Update a movie (Admin)',
    description: 'Update movie metadata, release dates, status, or genres.',
    security: BEARER_SECURITY,
    request: {
      params: z.object({ movieId: UuidSchema }),
      body: { required: true, content: jsonContent(UpdateMovieRequestSchema) },
    },
    responses: {
      200: {
        description: 'Movie updated.',
        content: jsonContent(MovieSchema),
      },
      400: errorResponse('Invalid movie update payload.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Admin role required.'),
      404: errorResponse('Movie not found.'),
    },
  });

  // ---------------------------------------------------------------------------
  // Showtimes, Pricing Rules & Concessions
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes',
    operationId: 'listShowtimes',
    tags: ['Showtimes'],
    summary: 'List showtimes with pagination and filters',
    description: 'Search showtimes by cinema, movie, date, format, timeSlot, or status.',
    security: PUBLIC_SECURITY,
    request: {
      query: ShowtimeListQuerySchema,
    },
    responses: {
      200: {
        description: 'Paginated list of showtimes.',
        content: jsonContent(PaginatedShowtimesResponseSchema),
      },
      400: errorResponse('Invalid showtime query parameters.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes/{showtimeId}',
    operationId: 'getShowtimeById',
    tags: ['Showtimes'],
    summary: 'Get showtime details',
    description: 'Retrieve showtime schedule and associated movie/cinema/screen names.',
    security: PUBLIC_SECURITY,
    request: {
      params: z.object({ showtimeId: UuidSchema }),
    },
    responses: {
      200: {
        description: 'Showtime details.',
        content: jsonContent(ShowtimeDetailSchema),
      },
      400: errorResponse('Invalid showtimeId.'),
      404: errorResponse('Showtime not found.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/showtimes',
    operationId: 'createShowtime',
    tags: ['Showtimes'],
    summary: 'Schedule a showtime (Manager/Admin)',
    description: 'Schedule a non-overlapping showtime in a cinema screen.',
    security: BEARER_SECURITY,
    request: {
      body: { required: true, content: jsonContent(CreateShowtimeRequestSchema) },
    },
    responses: {
      201: {
        description: 'Showtime scheduled.',
        content: jsonContent(ShowtimeSchema),
      },
      400: errorResponse('Invalid showtime payload.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Manager or Admin role within scoped cinema required.'),
      409: errorResponse('Showtime overlaps an existing screening on this screen.'),
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/showtimes/{showtimeId}/status',
    operationId: 'updateShowtimeStatus',
    tags: ['Showtimes'],
    summary: 'Transition showtime status (Manager/Admin)',
    description: 'Transition showtime between draft, on_sale, started, completed, or cancelled.',
    security: BEARER_SECURITY,
    request: {
      params: z.object({ showtimeId: UuidSchema }),
      body: { required: true, content: jsonContent(UpdateShowtimeStatusRequestSchema) },
    },
    responses: {
      200: {
        description: 'Showtime status updated.',
        content: jsonContent(ShowtimeSchema),
      },
      400: errorResponse('Invalid status transition.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Manager or Admin role within scoped cinema required.'),
      404: errorResponse('Showtime not found.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes/{showtimeId}/seats',
    operationId: 'getShowtimeSeatMap',
    tags: ['Showtimes'],
    summary: 'Get real-time seat map and pricing for a showtime',
    description: 'Return screen dimensions, seat availability, and computed VND ticket prices.',
    security: PUBLIC_SECURITY,
    request: {
      params: z.object({ showtimeId: UuidSchema }),
      query: z.object({ holdToken: UuidSchema.optional() }),
    },
    responses: {
      200: {
        description: 'Showtime seat map with live availability.',
        content: jsonContent(ShowtimeSeatMapResponseSchema),
      },
      400: errorResponse('Invalid showtimeId or holdToken.'),
      404: errorResponse('Showtime not found.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes/{showtimeId}/attendees',
    operationId: 'listShowtimeAttendees',
    tags: ['Showtimes'],
    summary: 'List confirmed attendees and check-in summary for a showtime (Staff/Manager/Admin)',
    description:
      'Return paginated per-seat confirmed ticket holders for a showtime with status/search filters and showtime-wide check-in counts. Staff and managers are scoped to their assigned cinema.',
    security: BEARER_SECURITY,
    request: {
      params: z.object({ showtimeId: UuidSchema }),
      query: ShowtimeAttendeeListQuerySchema,
    },
    responses: {
      200: {
        description: 'Paginated showtime attendees list and check-in summary.',
        content: jsonContent(ShowtimeAttendeesResponseSchema),
      },
      400: errorResponse('Invalid showtimeId or attendee query parameters.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Staff, Manager, or Admin role within scoped cinema required.'),
      404: errorResponse('Showtime not found.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/pricing-rules',
    operationId: 'listPricingRules',
    tags: ['Showtimes'],
    summary: 'List ticket pricing rules',
    description: 'Retrieve pricing matrix rules filtered optionally by cinemaId.',
    security: PUBLIC_SECURITY,
    request: {
      query: z.object({ cinemaId: UuidSchema.optional() }),
    },
    responses: {
      200: {
        description: 'List of pricing rules.',
        content: jsonContent(z.object({ data: z.array(PricingRuleSchema) })),
      },
      400: errorResponse('Invalid cinemaId filter.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/pricing-rules',
    operationId: 'createPricingRule',
    tags: ['Showtimes'],
    summary: 'Create a ticket pricing rule (Admin)',
    description: 'Create a chain-wide or cinema-specific pricing rule.',
    security: BEARER_SECURITY,
    request: {
      body: { required: true, content: jsonContent(CreatePricingRuleRequestSchema) },
    },
    responses: {
      201: {
        description: 'Pricing rule created.',
        content: jsonContent(PricingRuleSchema),
      },
      400: errorResponse('Invalid pricing rule payload.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Admin role required.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/concessions',
    operationId: 'listConcessions',
    tags: ['Showtimes'],
    summary: 'List concession combos',
    description: 'List active popcorn and drink combos available for a cinema or chain-wide.',
    security: PUBLIC_SECURITY,
    request: {
      query: z.object({ cinemaId: UuidSchema.optional() }),
    },
    responses: {
      200: {
        description: 'List of concession items.',
        content: jsonContent(z.object({ data: z.array(ConcessionItemSchema) })),
      },
      400: errorResponse('Invalid cinemaId filter.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/concessions',
    operationId: 'createConcession',
    tags: ['Showtimes'],
    summary: 'Create a concession combo (Admin)',
    description: 'Add a popcorn/drink combo item.',
    security: BEARER_SECURITY,
    request: {
      body: { required: true, content: jsonContent(CreateConcessionItemRequestSchema) },
    },
    responses: {
      201: {
        description: 'Concession item created.',
        content: jsonContent(ConcessionItemSchema),
      },
      400: errorResponse('Invalid concession payload.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Admin role required.'),
    },
  });

  // ---------------------------------------------------------------------------
  // Seat Holds, Bookings & Ticket Check-in
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'post',
    path: '/api/v1/seat-holds',
    operationId: 'holdSeats',
    tags: ['Bookings'],
    summary: 'Temporarily hold seats for checkout',
    description: 'Atomically lock 1-8 seats for a limited TTL while completing checkout.',
    security: PUBLIC_SECURITY,
    request: {
      body: { required: true, content: jsonContent(HoldSeatsRequestSchema) },
    },
    responses: {
      200: {
        description: 'Seats held successfully.',
        content: jsonContent(HoldSeatsResponseSchema),
      },
      400: errorResponse('Invalid seat hold payload.'),
      409: errorResponse('One or more selected seats are already held or booked.'),
      422: errorResponse('Single-seat orphan gap rule violated.'),
      429: errorResponse('Seat hold rate limit exceeded.'),
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/seat-holds/{holdToken}',
    operationId: 'releaseSeatHolds',
    tags: ['Bookings'],
    summary: 'Release held seats',
    description: 'Release all seat holds associated with a holdToken.',
    security: PUBLIC_SECURITY,
    request: {
      params: z.object({ holdToken: UuidSchema }),
    },
    responses: {
      200: {
        description: 'Held seats released.',
        content: jsonContent(MessageResponseSchema),
      },
      400: errorResponse('Invalid holdToken.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings',
    operationId: 'createBooking',
    tags: ['Bookings'],
    summary: 'Create a booking (Customer or Guest)',
    description:
      'Convert active seat holds and optional concessions into a pending_payment booking and initiate payment.',
    security: PUBLIC_SECURITY,
    request: {
      body: { required: true, content: jsonContent(CreateBookingRequestSchema) },
    },
    responses: {
      201: {
        description: 'Booking created and payment session initiated.',
        content: jsonContent(CreateBookingResponseSchema),
      },
      400: errorResponse('Invalid booking payload.'),
      409: errorResponse('Seat hold expired or seats no longer available.'),
      429: errorResponse('Booking creation rate limit exceeded.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/bookings',
    operationId: 'listBookings',
    tags: ['Bookings'],
    summary: 'List bookings (Own history for Customer/Staff, Manager/Admin scoped)',
    description:
      'Customers and staff receive only their own bookings; managers receive bookings for their assigned cinema; admins may view across cinemas or filter by cinemaId. Each booking includes its embedded showtime summary (movieTitle, cinemaName, screenName, format, startsAt, endsAt).',
    security: BEARER_SECURITY,
    request: {
      query: BookingListQuerySchema,
    },
    responses: {
      200: {
        description: 'Paginated list of bookings.',
        content: jsonContent(PaginatedBookingsResponseSchema),
      },
      400: errorResponse('Invalid booking list query.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Cinema scope or role forbidden.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/lookup',
    operationId: 'lookupPublicBooking',
    tags: ['Bookings'],
    summary: 'Look up booking with masked PII and gated QR access (Guest)',
    description:
      'Look up a booking by bookingCode with always-masked customer PII and embedded showtime summary (movieTitle, cinemaName, screenName, format, startsAt, endsAt). Passing bookingCode alone returns canManage: false with ticketQrCode: null for every seat. Supplying a valid guestManageToken (checkout session token or unexpired confirmation email token for a guest booking) returns canManage: true and reveals opaque per-seat ticketQrCode values only when the booking and seat status are confirmed. Invalid/expired tokens or tokens supplied for member-owned bookings return 404.',
    security: PUBLIC_SECURITY,
    request: {
      body: { required: true, content: jsonContent(PublicBookingLookupRequestSchema) },
    },
    responses: {
      200: {
        description: 'Masked booking summary.',
        content: jsonContent(PublicBookingLookupResponseSchema),
      },
      400: errorResponse('Invalid booking lookup request.'),
      404: errorResponse('Booking not found.'),
      429: errorResponse('Too many booking lookup attempts.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/bookings/{bookingCode}',
    operationId: 'getBookingByCode',
    tags: ['Bookings'],
    summary: 'Get booking details by code (Owner or Manager/Admin scoped)',
    description:
      'Retrieve full booking details including its embedded showtime summary (movieTitle, cinemaName, screenName, format, startsAt, endsAt). Customers and staff can only access their own bookings; managers are scoped to their assigned cinema. Returns 404 when accessed by a non-owner or outside scope to prevent IDOR.',
    security: BEARER_SECURITY,
    request: {
      params: z.object({ bookingCode: BookingCodeSchema }),
    },
    responses: {
      200: {
        description: 'Booking details.',
        content: jsonContent(BookingSchema),
      },
      400: errorResponse('Invalid bookingCode.'),
      401: errorResponse('Authentication required.'),
      404: errorResponse('Booking not found.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{bookingCode}/cancel',
    operationId: 'cancelBooking',
    tags: ['Bookings'],
    summary: 'Cancel a booking (Customer owner or Guest with manage token)',
    description:
      'Cancel an eligible booking according to cancellation policy (>= 2h before showtime by default, no checked-in seat) and release seats. Guests may authenticate with either the checkout session token or the unexpired emailed management token.',
    security: PUBLIC_SECURITY,
    request: {
      params: z.object({ bookingCode: BookingCodeSchema }),
      body: { required: true, content: jsonContent(CancelBookingRequestSchema) },
    },
    responses: {
      200: {
        description: 'Booking cancelled.',
        content: jsonContent(BookingSchema),
      },
      400: errorResponse('Invalid cancellation request.'),
      404: errorResponse('Booking not found or token mismatch.'),
      409: errorResponse('Booking can no longer be cancelled.'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/tickets/check-in',
    operationId: 'checkInTicket',
    tags: ['Bookings'],
    summary: 'Check in an e-ticket QR code (Staff/Manager/Admin)',
    description:
      'Validate ticket QR code against the selected showtime, enforce role/cinema scope, check-in time window, confirmed booking/seat status, and atomically mark the seat as checked in once.',
    security: BEARER_SECURITY,
    request: {
      body: { required: true, content: jsonContent(CheckInTicketRequestSchema) },
    },
    responses: {
      200: {
        description: 'Ticket checked in.',
        content: jsonContent(CheckInTicketResponseSchema),
      },
      400: errorResponse('Invalid ticket check-in payload.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Staff, Manager, or Admin role within scoped cinema required.'),
      404: errorResponse('Showtime or ticket QR code not found.'),
      409: errorResponse(
        'Ticket already checked in, booking/seat not confirmed, or showtime outside check-in window.',
      ),
      422: errorResponse('Ticket does not belong to the selected showtime.'),
      429: errorResponse('Too many check-in attempts.'),
    },
  });

  // ---------------------------------------------------------------------------
  // Reports
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'get',
    path: '/api/v1/reports/revenue',
    operationId: 'getRevenueReport',
    tags: ['Reports'],
    summary: 'Get revenue report (Manager/Admin)',
    description: 'Aggregate ticket and concession revenue by day, month, cinema, or movie.',
    security: BEARER_SECURITY,
    request: {
      query: ReportQuerySchema,
    },
    responses: {
      200: {
        description: 'Revenue aggregation report.',
        content: jsonContent(RevenueReportResponseSchema),
      },
      400: errorResponse('Invalid report date range or filter.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Manager or Admin role within scoped cinema required.'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/reports/occupancy',
    operationId: 'getOccupancyReport',
    tags: ['Reports'],
    summary: 'Get showtime seat occupancy report (Manager/Admin)',
    description:
      'Compute capacity-weighted seat occupancy rates across eligible showtimes (on_sale, started, completed), including zero-ticket showtimes, within the requested Vietnam date range.',
    security: BEARER_SECURITY,
    request: {
      query: OccupancyReportQuerySchema,
    },
    responses: {
      200: {
        description: 'Showtime occupancy report.',
        content: jsonContent(OccupancyReportResponseSchema),
      },
      400: errorResponse('Invalid report date range or filter.'),
      401: errorResponse('Authentication required.'),
      403: errorResponse('Manager or Admin role within scoped cinema required.'),
    },
  });

  // ---------------------------------------------------------------------------
  // Internal S2S Webhooks
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: 'post',
    path: '/api/v1/internal/webhooks/payment',
    operationId: 'receivePaymentWebhook',
    tags: ['Webhooks'],
    summary: 'Receive signed payment webhook (Internal S2S)',
    description:
      'Verify HMAC-SHA256 signature, 5-minute timestamp window, and eventId idempotency before updating booking status.',
    security: WEBHOOK_HMAC_SECURITY,
    request: {
      headers: z.object({
        'X-Webhook-Timestamp': z
          .string()
          .trim()
          .regex(/^\d{1,15}$/)
          .openapi({
            description: 'Unix epoch timestamp in seconds',
            example: '1796900000',
          }),
        'X-Webhook-Event-Id': UuidSchema.openapi({
          description: 'Unique UUID event identifier for replay protection',
        }),
        'X-Webhook-Signature': z
          .string()
          .trim()
          .regex(/^[0-9a-f]{64}$/)
          .openapi({
            description: '64-character lowercase hex HMAC-SHA256 signature',
            example: 'a3f4b1c2d3e4f5061728394a5b6c7d8e9f0a1b2c3d4e5f60718293a4b5c6d7e8',
          }),
      }),
      body: { required: true, content: jsonContent(PaymentWebhookPayloadSchema) },
    },
    responses: {
      200: {
        description: 'Webhook event processed or safely deduplicated.',
        content: jsonContent(PaymentWebhookAckResponseSchema),
      },
      400: errorResponse('Invalid webhook payload or missing required headers.'),
      401: errorResponse(
        'Invalid HMAC signature, expired timestamp (> 5 minutes), or replayed event.',
      ),
      404: errorResponse('Referenced booking not found.'),
    },
  });

  return registry;
}
