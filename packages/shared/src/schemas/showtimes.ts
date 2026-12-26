import { z } from '../zod.js';
import {
  BooleanQuerySchema,
  createPaginatedResponseSchema,
  DayTypeSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  PaginationQuerySchema,
  ScreenFormatSchema,
  SeatAvailabilityStatusSchema,
  SeatTypeSchema,
  ShowtimeStatusSchema,
  SortOrderSchema,
  TimeSlotSchema,
  UrlSchema,
  UuidSchema,
  VndAmountSchema,
} from './common.js';

export const ShowtimeSchema = z
  .object({
    id: UuidSchema,
    movieId: UuidSchema,
    cinemaId: UuidSchema,
    screenId: UuidSchema,
    format: ScreenFormatSchema,
    startsAt: IsoDateTimeSchema,
    endsAt: IsoDateTimeSchema,
    status: ShowtimeStatusSchema,
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .openapi('Showtime');

export const ShowtimeDetailSchema = ShowtimeSchema.extend({
  movieTitle: z.string().min(1).max(255).openapi({ example: 'Dune: Part Two' }),
  cinemaName: z.string().min(1).max(150).openapi({ example: 'CGV Vincom Dong Khoi' }),
  screenName: z.string().min(1).max(100).openapi({ example: 'Screen 01 - IMAX' }),
  minPriceVnd: VndAmountSchema.optional(),
}).openapi('ShowtimeDetail');

export const SHOWTIME_SORT_FIELDS = ['startsAt', 'createdAt'] as const;
export const ShowtimeSortFieldSchema = z.enum(SHOWTIME_SORT_FIELDS).openapi({
  description: 'Allowed sort column whitelist for showtime queries',
  example: 'startsAt',
});

export const ShowtimeListQuerySchema = PaginationQuerySchema.extend({
  cinemaId: UuidSchema.optional(),
  movieId: UuidSchema.optional(),
  date: IsoDateSchema.optional(),
  format: ScreenFormatSchema.optional(),
  timeSlot: TimeSlotSchema.optional(),
  status: ShowtimeStatusSchema.optional(),
  upcomingOnly: BooleanQuerySchema.optional().openapi({
    description:
      'When true, exclude showtimes whose startsAt is at or before the current server time',
    example: true,
  }),
  sortBy: ShowtimeSortFieldSchema.default('startsAt'),
  sortOrder: SortOrderSchema.default('asc'),
});

export const PaginatedShowtimesResponseSchema = createPaginatedResponseSchema(
  ShowtimeDetailSchema,
  'PaginatedShowtimesResponse',
);

export const CreateShowtimeRequestSchema = z
  .object({
    movieId: UuidSchema,
    cinemaId: UuidSchema,
    screenId: UuidSchema,
    format: ScreenFormatSchema,
    startsAt: IsoDateTimeSchema,
    endsAt: IsoDateTimeSchema,
  })
  .refine((data) => Date.parse(data.endsAt) > Date.parse(data.startsAt), {
    message: 'endsAt must be strictly after startsAt',
    path: ['endsAt'],
  })
  .openapi('CreateShowtimeRequest');

export const UpdateShowtimeStatusRequestSchema = z
  .object({
    status: ShowtimeStatusSchema,
  })
  .openapi('UpdateShowtimeStatusRequest');

export const ShowtimeSeatItemSchema = z
  .object({
    seatId: UuidSchema,
    rowLabel: z.string().min(1).max(4).openapi({ example: 'E' }),
    seatNumber: z.number().int().min(1).openapi({ example: 5 }),
    seatCode: z.string().min(1).max(10).openapi({ example: 'E5' }),
    gridRow: z.number().int().min(0).openapi({ example: 4 }),
    gridCol: z.number().int().min(0).openapi({ example: 5 }),
    seatType: SeatTypeSchema,
    pairGroupCode: z.string().min(1).max(10).nullable().openapi({ example: null }),
    status: SeatAvailabilityStatusSchema,
    priceVnd: VndAmountSchema,
    heldByCurrentSession: z.boolean().optional().openapi({ example: false }),
  })
  .openapi('ShowtimeSeatItem');

export const ShowtimeSeatMapResponseSchema = z
  .object({
    showtimeId: UuidSchema,
    screenId: UuidSchema,
    screenName: z.string().min(1).max(100).openapi({ example: 'Screen 01 - IMAX' }),
    rowCount: z.number().int().min(1).max(30).openapi({ example: 10 }),
    colCount: z.number().int().min(1).max(40).openapi({ example: 14 }),
    seats: z.array(ShowtimeSeatItemSchema),
    serverTime: IsoDateTimeSchema,
  })
  .openapi('ShowtimeSeatMapResponse');

export const PricingRuleSchema = z
  .object({
    id: UuidSchema,
    name: z.string().min(1).max(150).openapi({ example: '2D Standard Weekday Evening' }),
    cinemaId: UuidSchema.nullable(),
    format: ScreenFormatSchema,
    seatType: SeatTypeSchema,
    dayType: DayTypeSchema,
    timeSlot: TimeSlotSchema,
    priceVnd: VndAmountSchema,
    effectiveFrom: IsoDateSchema,
    effectiveTo: IsoDateSchema.nullable(),
    priority: z.number().int().min(-100).max(100).openapi({ example: 10 }),
    isActive: z.boolean().openapi({ example: true }),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .openapi('PricingRule');

export const CreatePricingRuleRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(150).openapi({ example: '2D Standard Weekday Evening' }),
    cinemaId: UuidSchema.nullable().default(null),
    format: ScreenFormatSchema,
    seatType: SeatTypeSchema,
    dayType: DayTypeSchema,
    timeSlot: TimeSlotSchema,
    priceVnd: VndAmountSchema,
    effectiveFrom: IsoDateSchema,
    effectiveTo: IsoDateSchema.nullable().default(null),
    priority: z.number().int().min(-100).max(100).default(0),
    isActive: z.boolean().default(true),
  })
  .refine((data) => data.effectiveTo === null || data.effectiveTo >= data.effectiveFrom, {
    message: 'effectiveTo must be on or after effectiveFrom',
    path: ['effectiveTo'],
  })
  .openapi('CreatePricingRuleRequest');

export const ConcessionItemSchema = z
  .object({
    id: UuidSchema,
    cinemaId: UuidSchema.nullable(),
    name: z.string().min(1).max(150).openapi({ example: 'Large Popcorn + 2 Pepsi' }),
    description: z
      .string()
      .nullable()
      .openapi({ example: 'Caramel popcorn 64oz and 2 large sodas' }),
    imageUrl: UrlSchema.nullable(),
    priceVnd: VndAmountSchema,
    isActive: z.boolean().openapi({ example: true }),
  })
  .openapi('ConcessionItem');

export const CreateConcessionItemRequestSchema = z
  .object({
    cinemaId: UuidSchema.nullable().default(null),
    name: z.string().trim().min(1).max(150).openapi({ example: 'Large Popcorn + 2 Pepsi' }),
    description: z.string().trim().nullable().optional(),
    imageUrl: UrlSchema.nullable().optional(),
    priceVnd: VndAmountSchema,
    isActive: z.boolean().default(true),
  })
  .openapi('CreateConcessionItemRequest');

export type Showtime = z.infer<typeof ShowtimeSchema>;
export type ShowtimeDetail = z.infer<typeof ShowtimeDetailSchema>;
export type ShowtimeSortField = z.infer<typeof ShowtimeSortFieldSchema>;
export type ShowtimeListQuery = z.infer<typeof ShowtimeListQuerySchema>;
export type PaginatedShowtimesResponse = z.infer<typeof PaginatedShowtimesResponseSchema>;
export type CreateShowtimeRequest = z.infer<typeof CreateShowtimeRequestSchema>;
export type UpdateShowtimeStatusRequest = z.infer<typeof UpdateShowtimeStatusRequestSchema>;
export type ShowtimeSeatItem = z.infer<typeof ShowtimeSeatItemSchema>;
export type ShowtimeSeatMapResponse = z.infer<typeof ShowtimeSeatMapResponseSchema>;
export type PricingRule = z.infer<typeof PricingRuleSchema>;
export type CreatePricingRuleRequest = z.infer<typeof CreatePricingRuleRequestSchema>;
export type ConcessionItem = z.infer<typeof ConcessionItemSchema>;
export type CreateConcessionItemRequest = z.infer<typeof CreateConcessionItemRequestSchema>;
