import { z } from '../zod.js';
import {
  BooleanQuerySchema,
  createPaginatedResponseSchema,
  IsoDateTimeSchema,
  PaginationQuerySchema,
  PhoneSchema,
  ScreenFormatSchema,
  SeatTypeSchema,
  SlugSchema,
  UuidSchema,
} from './common.js';

export const CinemaSchema = z
  .object({
    id: UuidSchema,
    name: z.string().min(1).max(150).openapi({ example: 'CGV Vincom Dong Khoi' }),
    slug: SlugSchema,
    address: z.string().min(1).max(300).openapi({ example: '72 Le Thanh Ton, District 1' }),
    city: z.string().min(1).max(100).openapi({ example: 'Ho Chi Minh City' }),
    phone: PhoneSchema.nullable(),
    isActive: z.boolean().openapi({ example: true }),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .openapi('Cinema');

export const CreateCinemaRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(150).openapi({ example: 'CGV Vincom Dong Khoi' }),
    slug: SlugSchema.max(160),
    address: z.string().trim().min(1).max(300).openapi({ example: '72 Le Thanh Ton, District 1' }),
    city: z.string().trim().min(1).max(100).openapi({ example: 'Ho Chi Minh City' }),
    phone: PhoneSchema.nullable().optional(),
    isActive: z.boolean().default(true),
  })
  .openapi('CreateCinemaRequest');

export const UpdateCinemaRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    slug: SlugSchema.max(160).optional(),
    address: z.string().trim().min(1).max(300).optional(),
    city: z.string().trim().min(1).max(100).optional(),
    phone: PhoneSchema.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'At least one cinema field must be provided',
  })
  .openapi('UpdateCinemaRequest');

export const CinemaListQuerySchema = PaginationQuerySchema.extend({
  city: z.string().trim().min(1).max(100).optional().openapi({ example: 'Ho Chi Minh City' }),
  isActive: BooleanQuerySchema.optional(),
  q: z.string().trim().min(1).max(150).optional().openapi({ example: 'Vincom' }),
});

export const PaginatedCinemasResponseSchema = createPaginatedResponseSchema(
  CinemaSchema,
  'PaginatedCinemasResponse',
);

export const ScreenSchema = z
  .object({
    id: UuidSchema,
    cinemaId: UuidSchema,
    name: z.string().min(1).max(100).openapi({ example: 'Screen 01 - IMAX' }),
    supportedFormats: z
      .array(ScreenFormatSchema)
      .min(1)
      .openapi({ example: ['2D', 'IMAX'] }),
    rowCount: z.number().int().min(1).max(30).openapi({ example: 10 }),
    colCount: z.number().int().min(1).max(40).openapi({ example: 14 }),
    isActive: z.boolean().openapi({ example: true }),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .openapi('Screen');

export const CreateScreenRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(100).openapi({ example: 'Screen 01 - IMAX' }),
    supportedFormats: z
      .array(ScreenFormatSchema)
      .min(1)
      .default(['2D'])
      .openapi({ example: ['2D', 'IMAX'] }),
    rowCount: z.number().int().min(1).max(30).openapi({ example: 10 }),
    colCount: z.number().int().min(1).max(40).openapi({ example: 14 }),
    isActive: z.boolean().default(true),
  })
  .refine((data) => new Set(data.supportedFormats).size === data.supportedFormats.length, {
    message: 'supportedFormats must not contain duplicates',
    path: ['supportedFormats'],
  })
  .openapi('CreateScreenRequest');

export const SeatSchema = z
  .object({
    id: UuidSchema,
    screenId: UuidSchema,
    rowLabel: z.string().min(1).max(4).openapi({ example: 'E' }),
    seatNumber: z.number().int().min(1).openapi({ example: 5 }),
    seatCode: z.string().min(1).max(10).openapi({ example: 'E5' }),
    gridRow: z.number().int().min(0).openapi({ example: 4 }),
    gridCol: z.number().int().min(0).openapi({ example: 5 }),
    seatType: SeatTypeSchema,
    pairGroupCode: z.string().min(1).max(10).nullable().openapi({ example: null }),
    isActive: z.boolean().openapi({ example: true }),
  })
  .openapi('Seat');

export const SeatInputSchema = z
  .object({
    rowLabel: z.string().trim().min(1).max(4).openapi({ example: 'E' }),
    seatNumber: z.number().int().min(1).openapi({ example: 5 }),
    seatCode: z.string().trim().min(1).max(10).openapi({ example: 'E5' }),
    gridRow: z.number().int().min(0).openapi({ example: 4 }),
    gridCol: z.number().int().min(0).openapi({ example: 5 }),
    seatType: SeatTypeSchema,
    pairGroupCode: z.string().trim().min(1).max(10).nullable().optional(),
    isActive: z.boolean().default(true),
  })
  .openapi('SeatInput');

export const ScreenSeatsResponseSchema = z
  .object({
    screenId: UuidSchema,
    name: z.string().min(1).max(100).openapi({ example: 'Phòng 01' }),
    rowCount: z.number().int().min(1).max(30).openapi({ example: 8 }),
    colCount: z.number().int().min(1).max(40).openapi({ example: 13 }),
    data: z.array(SeatSchema),
  })
  .openapi('ScreenSeatsResponse');

export const ReplaceScreenSeatsRequestSchema = z
  .object({
    rowCount: z.number().int().min(1).max(30).optional().openapi({ example: 10 }),
    seats: z.array(SeatInputSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const seenCodes = new Set<string>();
    const seenCoords = new Set<string>();

    data.seats.forEach((seat, index) => {
      if (seenCodes.has(seat.seatCode)) {
        ctx.addIssue({
          code: 'custom',
          path: ['seats', index, 'seatCode'],
          message: `Duplicate seatCode: ${seat.seatCode}`,
        });
      }
      seenCodes.add(seat.seatCode);

      const coordKey = `${seat.gridRow}:${seat.gridCol}`;
      if (seenCoords.has(coordKey)) {
        ctx.addIssue({
          code: 'custom',
          path: ['seats', index, 'gridRow'],
          message: `Duplicate seat grid coordinate (${seat.gridRow}, ${seat.gridCol})`,
        });
      }
      seenCoords.add(coordKey);
    });
  })
  .openapi('ReplaceScreenSeatsRequest');

export type Cinema = z.infer<typeof CinemaSchema>;
export type CreateCinemaRequest = z.infer<typeof CreateCinemaRequestSchema>;
export type UpdateCinemaRequest = z.infer<typeof UpdateCinemaRequestSchema>;
export type CinemaListQuery = z.infer<typeof CinemaListQuerySchema>;
export type PaginatedCinemasResponse = z.infer<typeof PaginatedCinemasResponseSchema>;
export type Screen = z.infer<typeof ScreenSchema>;
export type CreateScreenRequest = z.infer<typeof CreateScreenRequestSchema>;
export type Seat = z.infer<typeof SeatSchema>;
export type SeatInput = z.infer<typeof SeatInputSchema>;
export type ScreenSeatsResponse = z.infer<typeof ScreenSeatsResponseSchema>;
export type ReplaceScreenSeatsRequest = z.infer<typeof ReplaceScreenSeatsRequestSchema>;
