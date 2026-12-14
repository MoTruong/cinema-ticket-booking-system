import { z } from '../zod.js';
import {
  BookingCodeSchema,
  BookingStatusSchema,
  createPaginatedResponseSchema,
  EmailSchema,
  IsoDateTimeSchema,
  PaginationQuerySchema,
  PaymentProviderSchema,
  PhoneSchema,
  SeatTypeSchema,
  UrlSchema,
  UuidSchema,
  VndAmountSchema,
} from './common.js';

export const MAX_HOLD_SEATS = 8;

export const HoldSeatsRequestSchema = z
  .object({
    showtimeId: UuidSchema,
    seatIds: z.array(UuidSchema).min(1).max(MAX_HOLD_SEATS),
    holdToken: UuidSchema.optional(),
  })
  .refine((data) => new Set(data.seatIds).size === data.seatIds.length, {
    message: 'seatIds must not contain duplicates',
    path: ['seatIds'],
  })
  .openapi('HoldSeatsRequest');

export const HoldSeatsResponseSchema = z
  .object({
    holdToken: UuidSchema,
    showtimeId: UuidSchema,
    seatIds: z.array(UuidSchema).min(1),
    expiresAt: IsoDateTimeSchema,
  })
  .openapi('HoldSeatsResponse');

export const BookingConcessionInputSchema = z
  .object({
    concessionItemId: UuidSchema,
    quantity: z.number().int().min(1).max(20).openapi({ example: 2 }),
  })
  .openapi('BookingConcessionInput');

export const CreateBookingRequestSchema = z
  .object({
    showtimeId: UuidSchema,
    holdToken: UuidSchema,
    customerName: z.string().trim().min(1).max(150).openapi({ example: 'Nguyen Van A' }),
    customerEmail: EmailSchema,
    customerPhone: PhoneSchema,
    concessions: z.array(BookingConcessionInputSchema).max(20).default([]),
    paymentProvider: PaymentProviderSchema.default('mock_gateway'),
  })
  .openapi('CreateBookingRequest');

export const BookingSeatSchema = z
  .object({
    id: UuidSchema,
    seatId: UuidSchema,
    seatCode: z.string().min(1).max(10).openapi({ example: 'E5' }),
    seatType: SeatTypeSchema,
    unitPriceVnd: VndAmountSchema,
    status: BookingStatusSchema,
    ticketQrCode: z.string().min(8).max(64).nullable().openapi({ example: 'QR-CNM-8X4K2P9Q-E5' }),
    checkedInAt: IsoDateTimeSchema.nullable(),
  })
  .openapi('BookingSeat');

export const BookingConcessionSchema = z
  .object({
    id: UuidSchema,
    concessionItemId: UuidSchema,
    itemName: z.string().min(1).max(150).openapi({ example: 'Large Popcorn + 2 Pepsi' }),
    quantity: z.number().int().min(1).max(20).openapi({ example: 2 }),
    unitPriceVnd: VndAmountSchema,
    lineTotalVnd: VndAmountSchema,
  })
  .openapi('BookingConcession');

export const BookingSchema = z
  .object({
    id: UuidSchema,
    bookingCode: BookingCodeSchema,
    showtimeId: UuidSchema,
    cinemaId: UuidSchema,
    userId: UuidSchema.nullable(),
    customerName: z.string().min(1).max(150).openapi({ example: 'Nguyen Van A' }),
    customerEmail: EmailSchema,
    customerPhone: PhoneSchema,
    status: BookingStatusSchema,
    seatsTotalVnd: VndAmountSchema,
    concessionsTotalVnd: VndAmountSchema,
    totalAmountVnd: VndAmountSchema,
    paymentTransactionId: UuidSchema.nullable(),
    paymentExpiresAt: IsoDateTimeSchema.nullable(),
    confirmedAt: IsoDateTimeSchema.nullable(),
    cancelledAt: IsoDateTimeSchema.nullable(),
    cancellationReason: z.string().max(255).nullable().openapi({ example: null }),
    seats: z.array(BookingSeatSchema),
    concessions: z.array(BookingConcessionSchema),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .openapi('Booking');

export const CreateBookingResponseSchema = z
  .object({
    booking: BookingSchema,
    paymentUrl: UrlSchema.nullable(),
    paymentCheckoutToken: z.string().min(16).max(256).nullable().optional().openapi({
      description: 'Opaque per-session checkout bearer capability returned by Payment Service',
    }),
    guestManageToken: z.string().min(16).max(256).nullable().optional().openapi({
      description:
        'One-time opaque token for guest booking management and cancellation (null for authenticated customers)',
    }),
  })
  .openapi('CreateBookingResponse');

export const PaginatedBookingsResponseSchema = createPaginatedResponseSchema(
  BookingSchema,
  'PaginatedBookingsResponse',
);

export const PublicBookingLookupRequestSchema = z
  .object({
    bookingCode: BookingCodeSchema,
    guestManageToken: z.string().trim().min(16).max(256).optional().openapi({
      description: 'Opaque guest management token emailed with the booking confirmation',
      example: 'gst_7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c',
    }),
  })
  .openapi('PublicBookingLookupRequest');

export const PublicBookingLookupResponseSchema = z
  .object({
    bookingCode: BookingCodeSchema,
    showtimeId: UuidSchema,
    cinemaId: UuidSchema,
    status: BookingStatusSchema,
    maskedCustomerName: z.string().min(1).max(150).openapi({ example: 'N***** V** A' }),
    maskedCustomerEmail: z.string().min(1).max(255).openapi({ example: 'cu***@example.com' }),
    maskedCustomerPhone: z.string().min(1).max(20).openapi({ example: '090***4567' }),
    seatsTotalVnd: VndAmountSchema,
    concessionsTotalVnd: VndAmountSchema,
    totalAmountVnd: VndAmountSchema,
    confirmedAt: IsoDateTimeSchema.nullable(),
    seats: z.array(BookingSeatSchema),
    concessions: z.array(BookingConcessionSchema),
  })
  .openapi('PublicBookingLookupResponse');

export const CancelBookingRequestSchema = z
  .object({
    reason: z.string().trim().min(1).max(255).optional().openapi({ example: 'Schedule conflict' }),
    guestManageToken: z.string().trim().min(16).max(256).optional(),
  })
  .openapi('CancelBookingRequest');

export const BookingListQuerySchema = PaginationQuerySchema.extend({
  cinemaId: UuidSchema.optional(),
  showtimeId: UuidSchema.optional(),
  status: BookingStatusSchema.optional(),
  bookingCode: BookingCodeSchema.optional(),
});

export const CheckInTicketRequestSchema = z
  .object({
    ticketQrCode: z.string().trim().min(8).max(64).openapi({ example: 'QR-CNM-8X4K2P9Q-E5' }),
  })
  .openapi('CheckInTicketRequest');

export const CheckInTicketResponseSchema = z
  .object({
    bookingCode: BookingCodeSchema,
    bookingSeatId: UuidSchema,
    showtimeId: UuidSchema,
    seatCode: z.string().min(1).max(10).openapi({ example: 'E5' }),
    seatType: SeatTypeSchema,
    checkedInAt: IsoDateTimeSchema,
    checkedInBy: UuidSchema,
  })
  .openapi('CheckInTicketResponse');

export type HoldSeatsRequest = z.infer<typeof HoldSeatsRequestSchema>;
export type HoldSeatsResponse = z.infer<typeof HoldSeatsResponseSchema>;
export type BookingConcessionInput = z.infer<typeof BookingConcessionInputSchema>;
export type CreateBookingRequest = z.infer<typeof CreateBookingRequestSchema>;
export type BookingSeat = z.infer<typeof BookingSeatSchema>;
export type BookingConcession = z.infer<typeof BookingConcessionSchema>;
export type Booking = z.infer<typeof BookingSchema>;
export type CreateBookingResponse = z.infer<typeof CreateBookingResponseSchema>;
export type PaginatedBookingsResponse = z.infer<typeof PaginatedBookingsResponseSchema>;
export type PublicBookingLookupRequest = z.infer<typeof PublicBookingLookupRequestSchema>;
export type PublicBookingLookupResponse = z.infer<typeof PublicBookingLookupResponseSchema>;
export type CancelBookingRequest = z.infer<typeof CancelBookingRequestSchema>;
export type BookingListQuery = z.infer<typeof BookingListQuerySchema>;
export type CheckInTicketRequest = z.infer<typeof CheckInTicketRequestSchema>;
export type CheckInTicketResponse = z.infer<typeof CheckInTicketResponseSchema>;
