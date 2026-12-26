import { z } from '../zod.js';
import {
  BookingCodeSchema,
  BookingStatusSchema,
  createPaginatedResponseSchema,
  EmailSchema,
  IsoDateTimeSchema,
  PaginationMetaSchema,
  PaginationQuerySchema,
  PaymentProviderSchema,
  PhoneSchema,
  ScreenFormatSchema,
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
    ticketQrCode: z.string().min(8).max(64).nullable().openapi({
      description:
        'Opaque per-seat check-in QR payload (non-derivable from bookingCode; null unless booking/seat are confirmed and caller is authorized to view entry tickets)',
      example: 'TKT-9F8E7D6C5B4A39281726354453627180',
    }),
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

export const BookingShowtimeSummarySchema = z
  .object({
    id: UuidSchema,
    movieId: UuidSchema,
    movieTitle: z.string().min(1).max(200).openapi({ example: 'Hanh Trinh Ngan Ha' }),
    cinemaId: UuidSchema,
    cinemaName: z.string().min(1).max(150).openapi({ example: 'AURA Lang Dai Hoc' }),
    screenId: UuidSchema,
    screenName: z.string().min(1).max(100).openapi({ example: 'Phong 01' }),
    format: ScreenFormatSchema,
    startsAt: IsoDateTimeSchema,
    endsAt: IsoDateTimeSchema,
  })
  .openapi('BookingShowtimeSummary');

export const BookingSchema = z
  .object({
    id: UuidSchema,
    bookingCode: BookingCodeSchema,
    showtimeId: UuidSchema,
    cinemaId: UuidSchema,
    showtime: BookingShowtimeSummarySchema,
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
      description:
        'Guest management token from the checkout session (gst_<hex>) or expiring confirmation email link (gst_v1.<payload>.<sig>). Required to reveal active entry QR codes and authorize cancellation.',
      example: 'gst_7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c',
    }),
  })
  .openapi('PublicBookingLookupRequest');

export const PublicBookingLookupResponseSchema = z
  .object({
    bookingCode: BookingCodeSchema,
    showtimeId: UuidSchema,
    cinemaId: UuidSchema,
    showtime: BookingShowtimeSummarySchema.optional(),
    status: BookingStatusSchema,
    maskedCustomerName: z.string().min(1).max(150).openapi({ example: 'N***** V** A' }),
    maskedCustomerEmail: z.string().min(1).max(255).openapi({ example: 'cu***@example.com' }),
    maskedCustomerPhone: z.string().min(1).max(20).openapi({ example: '090***4567' }),
    seatsTotalVnd: VndAmountSchema,
    concessionsTotalVnd: VndAmountSchema,
    totalAmountVnd: VndAmountSchema,
    confirmedAt: IsoDateTimeSchema.nullable(),
    canManage: z.boolean().openapi({
      description:
        'True only when a valid guest management token was supplied for this guest booking, granting access to active entry QR codes and cancellation.',
      example: false,
    }),
    seats: z.array(BookingSeatSchema).openapi({
      description:
        'Seat line items. ticketQrCode is always null when canManage is false or when the booking/seat status is not confirmed.',
    }),
    concessions: z.array(BookingConcessionSchema),
  })
  .openapi('PublicBookingLookupResponse');

export const CancelBookingRequestSchema = z
  .object({
    reason: z.string().trim().min(1).max(255).optional().openapi({ example: 'Schedule conflict' }),
    guestManageToken: z.string().trim().min(16).max(256).optional().openapi({
      description:
        'Guest management token from the checkout session (gst_<hex>) or expiring confirmation email link (gst_v1.<payload>.<sig>). Required for guest cancellations.',
    }),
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
    showtimeId: UuidSchema.openapi({
      description: 'Selected showtime UUID being checked in',
    }),
    ticketQrCode: z.string().trim().min(8).max(64).openapi({
      description: 'Unique e-ticket QR code for a single seat',
      example: 'TKT-9F8E7D6C5B4A39281726354453627180',
    }),
  })
  .openapi('CheckInTicketRequest');

export const CheckInTicketResponseSchema = z
  .object({
    bookingCode: BookingCodeSchema,
    bookingSeatId: UuidSchema,
    showtimeId: UuidSchema,
    cinemaId: UuidSchema,
    ticketQrCode: z
      .string()
      .min(8)
      .max(64)
      .openapi({ example: 'TKT-9F8E7D6C5B4A39281726354453627180' }),
    seatCode: z.string().min(1).max(10).openapi({ example: 'E5' }),
    seatType: SeatTypeSchema,
    customerName: z.string().min(1).max(150).openapi({ example: 'Nguyen Van A' }),
    movieTitle: z.string().min(1).max(200).openapi({ example: 'Hanh Trinh Ngan Ha' }),
    cinemaName: z.string().min(1).max(150).openapi({ example: 'AURA Lang Dai Hoc' }),
    screenName: z.string().min(1).max(100).openapi({ example: 'Phong 01' }),
    startsAt: IsoDateTimeSchema,
    checkedInAt: IsoDateTimeSchema,
    checkedInBy: UuidSchema,
    checkedInByName: z.string().min(1).max(150).nullable().openapi({ example: 'Staff Demo' }),
  })
  .openapi('CheckInTicketResponse');

export const ATTENDEE_CHECK_IN_STATUSES = ['not_checked_in', 'checked_in'] as const;

export const AttendeeCheckInStatusSchema = z.enum(ATTENDEE_CHECK_IN_STATUSES).openapi({
  description: 'Check-in status of a confirmed seat ticket',
  example: 'not_checked_in',
});

export const ShowtimeAttendeeListQuerySchema = PaginationQuerySchema.extend({
  status: AttendeeCheckInStatusSchema.optional(),
  q: z.string().trim().min(1).max(150).optional().openapi({
    description:
      'Case-insensitive search across ticket QR code, booking code, seat code, customer name, email, or phone',
    example: 'Nguyen',
  }),
});

export const ShowtimeAttendeeItemSchema = z
  .object({
    bookingSeatId: UuidSchema,
    bookingId: UuidSchema,
    bookingCode: BookingCodeSchema,
    seatId: UuidSchema,
    seatCode: z.string().min(1).max(10).openapi({ example: 'E5' }),
    seatType: SeatTypeSchema,
    ticketQrCode: z
      .string()
      .min(8)
      .max(64)
      .nullable()
      .openapi({ example: 'TKT-9F8E7D6C5B4A39281726354453627180' }),
    customerName: z.string().min(1).max(150).openapi({ example: 'Nguyen Van A' }),
    customerEmail: EmailSchema,
    customerPhone: PhoneSchema,
    checkInStatus: AttendeeCheckInStatusSchema,
    checkedInAt: IsoDateTimeSchema.nullable(),
    checkedInBy: UuidSchema.nullable(),
    checkedInByName: z.string().min(1).max(150).nullable().openapi({ example: 'Staff Demo' }),
    bookingConfirmedAt: IsoDateTimeSchema.nullable(),
  })
  .openapi('ShowtimeAttendeeItem');

export const ShowtimeAttendeesSummarySchema = z
  .object({
    totalValidTickets: z.number().int().min(0).openapi({
      description:
        'Total confirmed (valid) seat tickets across the entire showtime, independent of pagination or filters',
      example: 42,
    }),
    checkedInCount: z.number().int().min(0).openapi({
      description:
        'Total checked-in valid seat tickets across the entire showtime, independent of pagination or filters',
      example: 18,
    }),
    notCheckedInCount: z.number().int().min(0).openapi({
      description:
        'Total valid seat tickets not yet checked in across the entire showtime, independent of pagination or filters',
      example: 24,
    }),
  })
  .openapi('ShowtimeAttendeesSummary');

export const ShowtimeAttendeesResponseSchema = z
  .object({
    showtimeId: UuidSchema,
    cinemaId: UuidSchema,
    summary: ShowtimeAttendeesSummarySchema,
    data: z.array(ShowtimeAttendeeItemSchema),
    pagination: PaginationMetaSchema,
  })
  .openapi('ShowtimeAttendeesResponse');

export type HoldSeatsRequest = z.infer<typeof HoldSeatsRequestSchema>;
export type HoldSeatsResponse = z.infer<typeof HoldSeatsResponseSchema>;
export type BookingConcessionInput = z.infer<typeof BookingConcessionInputSchema>;
export type CreateBookingRequest = z.infer<typeof CreateBookingRequestSchema>;
export type BookingSeat = z.infer<typeof BookingSeatSchema>;
export type BookingConcession = z.infer<typeof BookingConcessionSchema>;
export type BookingShowtimeSummary = z.infer<typeof BookingShowtimeSummarySchema>;
export type Booking = z.infer<typeof BookingSchema>;
export type CreateBookingResponse = z.infer<typeof CreateBookingResponseSchema>;
export type PaginatedBookingsResponse = z.infer<typeof PaginatedBookingsResponseSchema>;
export type PublicBookingLookupRequest = z.infer<typeof PublicBookingLookupRequestSchema>;
export type PublicBookingLookupResponse = z.infer<typeof PublicBookingLookupResponseSchema>;
export type CancelBookingRequest = z.infer<typeof CancelBookingRequestSchema>;
export type BookingListQuery = z.infer<typeof BookingListQuerySchema>;
export type CheckInTicketRequest = z.infer<typeof CheckInTicketRequestSchema>;
export type CheckInTicketResponse = z.infer<typeof CheckInTicketResponseSchema>;
export type AttendeeCheckInStatus = z.infer<typeof AttendeeCheckInStatusSchema>;
export type ShowtimeAttendeeListQuery = z.infer<typeof ShowtimeAttendeeListQuerySchema>;
export type ShowtimeAttendeeItem = z.infer<typeof ShowtimeAttendeeItemSchema>;
export type ShowtimeAttendeesSummary = z.infer<typeof ShowtimeAttendeesSummarySchema>;
export type ShowtimeAttendeesResponse = z.infer<typeof ShowtimeAttendeesResponseSchema>;
