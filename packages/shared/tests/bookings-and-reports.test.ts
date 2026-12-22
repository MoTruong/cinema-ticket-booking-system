import { describe, expect, it } from 'vitest';
import {
  BookingListQuerySchema,
  BookingSchema,
  CancelBookingRequestSchema,
  CheckInTicketRequestSchema,
  CheckInTicketResponseSchema,
  CreateBookingRequestSchema,
  HoldSeatsRequestSchema,
  OccupancyReportResponseSchema,
  PublicBookingLookupRequestSchema,
  PublicBookingLookupResponseSchema,
  ReportQuerySchema,
  RevenueReportResponseSchema,
} from '../src/index.js';

const UUID_1 = '550e8400-e29b-41d4-a716-446655440000';
const UUID_2 = '550e8400-e29b-41d4-a716-446655440001';
const UUID_3 = '550e8400-e29b-41d4-a716-446655440002';
const NOW_ISO = '2026-12-20T12:30:00Z';

describe('Bookings and Reports schemas', () => {
  it('validates HoldSeatsRequestSchema bounds (1..8 unique seats)', () => {
    expect(
      HoldSeatsRequestSchema.safeParse({
        showtimeId: UUID_1,
        seatIds: [UUID_2, UUID_3],
      }).success,
    ).toBe(true);

    expect(
      HoldSeatsRequestSchema.safeParse({
        showtimeId: UUID_1,
        seatIds: [],
      }).success,
    ).toBe(false);

    expect(
      HoldSeatsRequestSchema.safeParse({
        showtimeId: UUID_1,
        seatIds: [UUID_2, UUID_2],
      }).success,
    ).toBe(false);

    const nineUniqueIds = Array.from(
      { length: 9 },
      (_, idx) => `550e8400-e29b-41d4-a716-44665544000${idx}`,
    );
    expect(
      HoldSeatsRequestSchema.safeParse({
        showtimeId: UUID_1,
        seatIds: nineUniqueIds,
      }).success,
    ).toBe(false);
  });

  it('validates CreateBookingRequestSchema for checkout with concessions', () => {
    const parsed = CreateBookingRequestSchema.parse({
      showtimeId: UUID_1,
      holdToken: UUID_2,
      customerName: 'Le Minh C',
      customerEmail: 'guest@example.com',
      customerPhone: '0909888777',
      concessions: [{ concessionItemId: UUID_3, quantity: 2 }],
    });
    expect(parsed.paymentProvider).toBe('mock_gateway');
    expect(parsed.concessions).toHaveLength(1);

    expect(
      CreateBookingRequestSchema.safeParse({
        showtimeId: UUID_1,
        holdToken: UUID_2,
        customerName: 'Le Minh C',
        customerEmail: 'guest@example.com',
        customerPhone: '0909888777',
        concessions: [{ concessionItemId: UUID_3, quantity: 25 }],
      }).success,
    ).toBe(false);
  });

  it('strips guestManageTokenHash from BookingSchema responses', () => {
    const parsed = BookingSchema.parse({
      id: UUID_1,
      bookingCode: 'CNM-8X4K2P9Q',
      showtimeId: UUID_2,
      cinemaId: UUID_3,
      userId: null,
      customerName: 'Le Minh C',
      customerEmail: 'guest@example.com',
      customerPhone: '0909888777',
      guestManageTokenHash: 'sha256_secret_hash',
      status: 'confirmed',
      seatsTotalVnd: 190000,
      concessionsTotalVnd: 0,
      totalAmountVnd: 190000,
      paymentTransactionId: UUID_1,
      paymentExpiresAt: NOW_ISO,
      confirmedAt: NOW_ISO,
      cancelledAt: null,
      cancellationReason: null,
      seats: [
        {
          id: UUID_1,
          seatId: UUID_2,
          seatCode: 'E5',
          seatType: 'standard',
          unitPriceVnd: 95000,
          status: 'confirmed',
          ticketQrCode: 'QR-CNM-8X4K2P9Q-E5',
          checkedInAt: null,
        },
      ],
      concessions: [],
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
    });

    expect('guestManageTokenHash' in parsed).toBe(false);
  });

  it('validates PublicBookingLookupRequestSchema and masked PublicBookingLookupResponseSchema', () => {
    expect(
      PublicBookingLookupRequestSchema.safeParse({
        bookingCode: 'CNM-8X4K2P9Q',
        guestManageToken: 'gst_7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c',
      }).success,
    ).toBe(true);

    expect(
      PublicBookingLookupRequestSchema.safeParse({
        bookingCode: 'bad code!!',
      }).success,
    ).toBe(false);

    expect(
      PublicBookingLookupResponseSchema.safeParse({
        bookingCode: 'CNM-8X4K2P9Q',
        showtimeId: UUID_1,
        cinemaId: UUID_2,
        status: 'confirmed',
        maskedCustomerName: 'L* M*** C',
        maskedCustomerEmail: 'gu***@example.com',
        maskedCustomerPhone: '090***8777',
        seatsTotalVnd: 95000,
        concessionsTotalVnd: 0,
        totalAmountVnd: 95000,
        confirmedAt: NOW_ISO,
        seats: [],
        concessions: [],
      }).success,
    ).toBe(true);
  });

  it('validates CancelBookingRequestSchema and BookingListQuerySchema', () => {
    expect(CancelBookingRequestSchema.safeParse({ reason: 'Changed schedule' }).success).toBe(true);
    expect(
      BookingListQuerySchema.parse({
        page: '1',
        pageSize: '10',
        status: 'confirmed',
      }).pageSize,
    ).toBe(10);
  });

  it('validates CheckInTicketRequestSchema and CheckInTicketResponseSchema', () => {
    expect(
      CheckInTicketRequestSchema.safeParse({ ticketQrCode: 'QR-CNM-8X4K2P9Q-E5' }).success,
    ).toBe(true);
    expect(CheckInTicketRequestSchema.safeParse({ ticketQrCode: 'short' }).success).toBe(false);

    expect(
      CheckInTicketResponseSchema.safeParse({
        bookingCode: 'CNM-8X4K2P9Q',
        bookingSeatId: UUID_1,
        showtimeId: UUID_2,
        seatCode: 'E5',
        seatType: 'standard',
        checkedInAt: NOW_ISO,
        checkedInBy: UUID_3,
      }).success,
    ).toBe(true);
  });

  it('enforces date ordering and groupBy whitelist on ReportQuerySchema', () => {
    const parsed = ReportQuerySchema.parse({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(parsed.groupBy).toBe('day');

    expect(
      ReportQuerySchema.safeParse({
        from: '2026-12-20',
        to: '2026-12-01',
        groupBy: 'cinema',
      }).success,
    ).toBe(false);

    expect(
      ReportQuerySchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-31',
        groupBy: 'sql_column',
      }).success,
    ).toBe(false);
  });

  it('validates RevenueReportResponseSchema and OccupancyReportResponseSchema boundaries', () => {
    expect(
      RevenueReportResponseSchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-31',
        groupBy: 'day',
        summary: {
          totalBookings: 10,
          totalTicketsSold: 25,
          totalSeatsRevenueVnd: 2000000,
          totalConcessionsRevenueVnd: 500000,
          totalRevenueVnd: 2500000,
        },
        buckets: [
          {
            key: '2026-12-20',
            label: '20/12/2026',
            bookingsCount: 10,
            ticketsSold: 25,
            seatsRevenueVnd: 2000000,
            concessionsRevenueVnd: 500000,
            totalRevenueVnd: 2500000,
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      RevenueReportResponseSchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-31',
        groupBy: 'day',
        summary: {
          totalBookings: 10,
          totalTicketsSold: 25,
          totalRevenueVnd: 2500000,
        },
        buckets: [],
      }).success,
    ).toBe(false);

    expect(
      RevenueReportResponseSchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-31',
        groupBy: 'day',
        summary: {
          totalBookings: 10,
          totalTicketsSold: 25,
          totalSeatsRevenueVnd: -100,
          totalConcessionsRevenueVnd: 0,
          totalRevenueVnd: 2500000,
        },
        buckets: [],
      }).success,
    ).toBe(false);

    expect(
      OccupancyReportResponseSchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-31',
        averageOccupancyRate: 120,
        items: [],
      }).success,
    ).toBe(false);
  });
});
