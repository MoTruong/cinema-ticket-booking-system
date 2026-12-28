import { z } from '../zod.js';

export const USER_ROLES = ['guest', 'customer', 'staff', 'manager', 'admin'] as const;
export const AUTHENTICATED_ROLES = ['customer', 'staff', 'manager', 'admin'] as const;
export const CINEMA_SCOPED_ROLES = ['staff', 'manager'] as const;
export const SCREEN_FORMATS = ['2D', '3D', 'IMAX'] as const;
export const SEAT_TYPES = ['standard', 'vip', 'couple'] as const;
export const SEAT_AVAILABILITY_STATUSES = ['available', 'held', 'booked', 'unavailable'] as const;
export const AGE_RATINGS = ['P', 'K', 'T13', 'T16', 'T18', 'C'] as const;
export const MOVIE_STATUSES = ['coming_soon', 'now_showing', 'ended'] as const;
export const DAY_TYPES = ['weekday', 'weekend', 'holiday'] as const;
export const TIME_SLOTS = ['morning', 'afternoon', 'evening', 'late_night', 'all_day'] as const;
export const SHOWTIME_STATUSES = ['draft', 'on_sale', 'started', 'completed', 'cancelled'] as const;
export const BOOKING_STATUSES = [
  'pending_payment',
  'confirmed',
  'cancelled',
  'expired',
  'refunded',
] as const;
export const PAYMENT_PROVIDERS = ['mock_gateway', 'mock_vnpay', 'mock_momo', 'mock_card'] as const;
export const PAYMENT_STATUSES = [
  'pending',
  'succeeded',
  'failed',
  'cancelled',
  'expired',
  'refunded',
] as const;
export const WEBHOOK_EVENT_TYPES = [
  'payment.succeeded',
  'payment.failed',
  'payment.cancelled',
  'payment.refunded',
] as const;
export const NOTIFICATION_TYPES = [
  'email_verification',
  'password_reset',
  'booking_ticket',
  'booking_cancelled',
] as const;
export const SORT_ORDERS = ['asc', 'desc'] as const;

export const UserRoleSchema = z.enum(USER_ROLES).openapi({
  description: 'System user role including unauthenticated guest',
  example: 'customer',
});
export const AuthenticatedRoleSchema = z.enum(AUTHENTICATED_ROLES).openapi({
  description: 'Database-backed authenticated user role',
  example: 'customer',
});
export const ScreenFormatSchema = z.enum(SCREEN_FORMATS).openapi({
  description: 'Cinema screening format',
  example: '2D',
});
export const SeatTypeSchema = z.enum(SEAT_TYPES).openapi({
  description: 'Seat tier inside a screen',
  example: 'standard',
});
export const SeatAvailabilityStatusSchema = z.enum(SEAT_AVAILABILITY_STATUSES).openapi({
  description: 'Real-time seat availability for a showtime',
  example: 'available',
});
export const AgeRatingSchema = z.enum(AGE_RATINGS).openapi({
  description: 'Vietnam film age classification',
  example: 'T13',
});
export const MovieStatusSchema = z.enum(MOVIE_STATUSES).openapi({
  description: 'Movie release status',
  example: 'now_showing',
});
export const DayTypeSchema = z.enum(DAY_TYPES).openapi({
  description: 'Pricing day category',
  example: 'weekday',
});
export const TimeSlotSchema = z.enum(TIME_SLOTS).openapi({
  description: 'Showtime time slot in Asia/Ho_Chi_Minh timezone',
  example: 'evening',
});
export const ShowtimeStatusSchema = z.enum(SHOWTIME_STATUSES).openapi({
  description: 'Showtime operational lifecycle status',
  example: 'on_sale',
});
export const BookingStatusSchema = z.enum(BOOKING_STATUSES).openapi({
  description: 'Booking and ticket status',
  example: 'confirmed',
});
export const PaymentProviderSchema = z.enum(PAYMENT_PROVIDERS).openapi({
  description: 'Mock payment gateway provider',
  example: 'mock_gateway',
});
export const PaymentStatusSchema = z.enum(PAYMENT_STATUSES).openapi({
  description: 'Payment transaction status',
  example: 'succeeded',
});
export const WebhookEventTypeSchema = z.enum(WEBHOOK_EVENT_TYPES).openapi({
  description: 'Payment webhook event type',
  example: 'payment.succeeded',
});
export const NotificationTypeSchema = z.enum(NOTIFICATION_TYPES).openapi({
  description: 'Outbound email notification category',
  example: 'booking_ticket',
});
export const SortOrderSchema = z.enum(SORT_ORDERS).openapi({
  description: 'Sort direction',
  example: 'desc',
});

export type UserRole = z.infer<typeof UserRoleSchema>;
export type AuthenticatedRole = z.infer<typeof AuthenticatedRoleSchema>;
export type ScreenFormat = z.infer<typeof ScreenFormatSchema>;
export type SeatType = z.infer<typeof SeatTypeSchema>;
export type SeatAvailabilityStatus = z.infer<typeof SeatAvailabilityStatusSchema>;
export type AgeRating = z.infer<typeof AgeRatingSchema>;
export type MovieStatus = z.infer<typeof MovieStatusSchema>;
export type DayType = z.infer<typeof DayTypeSchema>;
export type TimeSlot = z.infer<typeof TimeSlotSchema>;
export type ShowtimeStatus = z.infer<typeof ShowtimeStatusSchema>;
export type BookingStatus = z.infer<typeof BookingStatusSchema>;
export type PaymentProvider = z.infer<typeof PaymentProviderSchema>;
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;
export type WebhookEventType = z.infer<typeof WebhookEventTypeSchema>;
export type NotificationType = z.infer<typeof NotificationTypeSchema>;
export type SortOrder = z.infer<typeof SortOrderSchema>;

export const UuidSchema = z.uuid().openapi({
  format: 'uuid',
  description: 'UUID identifier',
  example: '550e8400-e29b-41d4-a716-446655440000',
});

export const EmailSchema = z.email().max(255).openapi({
  format: 'email',
  description: 'Email address',
  example: 'customer@example.com',
});

export const PhoneSchema = z
  .string()
  .trim()
  .regex(/^[+0-9\s-]{8,20}$/, 'Phone number must be 8-20 valid characters')
  .openapi({
    description: 'Contact phone number',
    example: '0901234567',
  });

export const SlugSchema = z
  .string()
  .trim()
  .min(1)
  .max(280)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase kebab-case')
  .openapi({
    description: 'URL-safe lowercase slug',
    example: 'cgv-vincom-dong-khoi',
  });

export const IsoDateSchema = z.iso.date().openapi({
  format: 'date',
  description: 'ISO 8601 calendar date (YYYY-MM-DD)',
  example: '2026-12-20',
});

export const IsoDateTimeSchema = z.iso.datetime({ offset: true }).openapi({
  format: 'date-time',
  description: 'ISO 8601 timestamp',
  example: '2026-12-20T12:30:00Z',
});

export const VndAmountSchema = z.number().int().min(0).openapi({
  description: 'Monetary amount in integer VND',
  example: 95000,
});

export const BookingCodeSchema = z
  .string()
  .trim()
  .regex(/^[A-Z0-9-]{4,16}$/, 'Invalid booking code format')
  .openapi({
    description: 'Public booking reference code',
    example: 'CNM-8X4K2P9Q',
  });

export const UrlSchema = z
  .url({ protocol: /^https?$/ })
  .max(500)
  .openapi({
    format: 'uri',
    description: 'Absolute HTTP/HTTPS URL',
    example: 'https://cdn.example.com/posters/movie.jpg',
  });

export const BooleanQuerySchema = z.stringbool().openapi({
  type: 'boolean',
  description: 'Boolean query flag (true/false)',
  example: true,
});

export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 20;

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1).openapi({
    description: '1-based page number',
    example: 1,
  }),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE).openapi({
    description: 'Number of items per page (max 100)',
    example: 20,
  }),
});

export const PaginationMetaSchema = z
  .object({
    page: z.number().int().min(1).openapi({ example: 1 }),
    pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE).openapi({ example: 20 }),
    totalItems: z.number().int().min(0).openapi({ example: 42 }),
    totalPages: z.number().int().min(0).openapi({ example: 3 }),
  })
  .openapi('PaginationMeta');

export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;
export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

/**
 * Build a named paginated list response schema wrapping a resource item schema.
 */
export function createPaginatedResponseSchema<T extends z.ZodType>(itemSchema: T, name: string) {
  return z
    .object({
      data: z.array(itemSchema),
      pagination: PaginationMetaSchema,
    })
    .openapi(name);
}

export const ValidationIssueSchema = z
  .object({
    path: z.string().openapi({ example: 'email' }),
    message: z.string().openapi({ example: 'Invalid email address' }),
  })
  .openapi('ValidationIssue');

export const ErrorResponseSchema = z
  .object({
    error: z.object({
      code: z.string().min(1).openapi({ example: 'VALIDATION_ERROR' }),
      message: z.string().min(1).openapi({ example: 'Request validation failed' }),
      details: z.array(ValidationIssueSchema).optional(),
    }),
    requestId: z.string().optional().openapi({ example: 'req-01J9X7K2M4' }),
  })
  .openapi('ErrorResponse');

export const MessageResponseSchema = z
  .object({
    message: z.string().min(1).openapi({ example: 'Operation completed successfully' }),
  })
  .openapi('MessageResponse');

export const HealthResponseSchema = z
  .object({
    status: z.enum(['ok', 'unavailable']).openapi({ example: 'ok' }),
    service: z.string().min(1).openapi({ example: '@ctbs/api' }),
    version: z.string().min(1).openapi({ example: '0.1.0' }),
    uptimeSeconds: z.number().int().min(0).openapi({ example: 120 }),
    timestamp: IsoDateTimeSchema,
    checks: z.object({
      database: z.enum(['ok', 'error', 'skipped']).openapi({ example: 'ok' }),
    }),
  })
  .openapi('HealthResponse');

export type ValidationIssue = z.infer<typeof ValidationIssueSchema>;
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
export type MessageResponse = z.infer<typeof MessageResponseSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
