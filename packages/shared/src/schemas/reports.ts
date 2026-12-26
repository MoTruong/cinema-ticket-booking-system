import { z } from '../zod.js';
import { IsoDateSchema, IsoDateTimeSchema, UuidSchema, VndAmountSchema } from './common.js';

export const REPORT_GROUP_BY = ['day', 'month', 'cinema', 'movie'] as const;
export const ReportGroupBySchema = z.enum(REPORT_GROUP_BY).openapi({
  description: 'Aggregation dimension for revenue report',
  example: 'day',
});

const BaseReportFilterShape = {
  from: IsoDateSchema,
  to: IsoDateSchema,
  cinemaId: UuidSchema.optional(),
  movieId: UuidSchema.optional(),
};

export const ReportQuerySchema = z
  .object({
    ...BaseReportFilterShape,
    groupBy: ReportGroupBySchema.default('day'),
  })
  .refine((data) => data.to >= data.from, {
    message: 'to date must be on or after from date',
    path: ['to'],
  })
  .openapi('ReportQuery');

export const OccupancyReportQuerySchema = z
  .object(BaseReportFilterShape)
  .refine((data) => data.to >= data.from, {
    message: 'to date must be on or after from date',
    path: ['to'],
  })
  .openapi('OccupancyReportQuery');

export const RevenueReportBucketSchema = z
  .object({
    key: z.string().min(1).openapi({ example: '2026-12-20' }),
    label: z.string().min(1).openapi({ example: '20/12/2026' }),
    bookingsCount: z.number().int().min(0).openapi({ example: 24 }),
    ticketsSold: z.number().int().min(0).openapi({ example: 56 }),
    seatsRevenueVnd: VndAmountSchema,
    concessionsRevenueVnd: VndAmountSchema,
    totalRevenueVnd: VndAmountSchema,
  })
  .openapi('RevenueReportBucket');

export const RevenueReportSummarySchema = z
  .object({
    totalBookings: z.number().int().min(0).openapi({ example: 120 }),
    totalTicketsSold: z.number().int().min(0).openapi({ example: 290 }),
    totalSeatsRevenueVnd: VndAmountSchema,
    totalConcessionsRevenueVnd: VndAmountSchema,
    totalRevenueVnd: VndAmountSchema,
  })
  .openapi('RevenueReportSummary');

export const RevenueReportResponseSchema = z
  .object({
    from: IsoDateSchema,
    to: IsoDateSchema,
    groupBy: ReportGroupBySchema,
    summary: RevenueReportSummarySchema,
    buckets: z.array(RevenueReportBucketSchema),
  })
  .openapi('RevenueReportResponse');

export const OccupancyReportItemSchema = z
  .object({
    showtimeId: UuidSchema,
    cinemaId: UuidSchema,
    cinemaName: z.string().min(1).max(150).openapi({ example: 'CGV Vincom Dong Khoi' }),
    screenId: UuidSchema,
    screenName: z.string().min(1).max(100).openapi({ example: 'Phong 01' }),
    movieId: UuidSchema,
    movieTitle: z.string().min(1).max(255).openapi({ example: 'Dune: Part Two' }),
    startsAt: IsoDateTimeSchema,
    totalSeats: z.number().int().min(0).openapi({ example: 120 }),
    soldSeats: z.number().int().min(0).openapi({ example: 96 }),
    occupancyRate: z.number().min(0).max(100).openapi({ example: 80 }),
  })
  .openapi('OccupancyReportItem');

export const OccupancyReportResponseSchema = z
  .object({
    from: IsoDateSchema,
    to: IsoDateSchema,
    totalShowtimes: z.number().int().min(0).openapi({ example: 2 }),
    totalSeats: z.number().int().min(0).openapi({ example: 30 }),
    totalSoldSeats: z.number().int().min(0).openapi({ example: 3 }),
    averageOccupancyRate: z.number().min(0).max(100).openapi({ example: 10 }),
    items: z.array(OccupancyReportItemSchema),
  })
  .openapi('OccupancyReportResponse');

export type ReportGroupBy = z.infer<typeof ReportGroupBySchema>;
export type ReportQuery = z.infer<typeof ReportQuerySchema>;
export type OccupancyReportQuery = z.infer<typeof OccupancyReportQuerySchema>;
export type RevenueReportBucket = z.infer<typeof RevenueReportBucketSchema>;
export type RevenueReportSummary = z.infer<typeof RevenueReportSummarySchema>;
export type RevenueReportResponse = z.infer<typeof RevenueReportResponseSchema>;
export type OccupancyReportItem = z.infer<typeof OccupancyReportItemSchema>;
export type OccupancyReportResponse = z.infer<typeof OccupancyReportResponseSchema>;
