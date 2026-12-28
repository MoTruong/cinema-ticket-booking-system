import { describe, expect, it } from 'vitest';
import {
  AttendeeCheckInStatusSchema,
  BookingListQuerySchema,
  BookingSchema,
  BookingShowtimeSummarySchema,
  CancelBookingRequestSchema,
  CheckInTicketRequestSchema,
  CheckInTicketResponseSchema,
  CreateBookingRequestSchema,
  HoldSeatsRequestSchema,
  OccupancyReportQuerySchema,
  OccupancyReportResponseSchema,
  PublicBookingLookupRequestSchema,
  PublicBookingLookupResponseSchema,
  ReportQuerySchema,
  RevenueReportResponseSchema,
  ShowtimeAttendeeListQuerySchema,
  ShowtimeAttendeesResponseSchema,
} from '../src/index.js';

const UUID_1 = '550e8400-e29b-41d4-a716-446655440000';
const UUID_2 = '550e8400-e29b-41d4-a716-446655440001';
const UUID_3 = '550e8400-e29b-41d4-a716-446655440002';
const NOW_ISO = '2026-12-20T12:30:00Z';
const SHOWTIME_END_ISO = '2026-12-20T14:45:00Z';
const SAMPLE_SHOWTIME_SUMMARY = {
  id: UUID_2,
  movieId: UUID_1,
  movieTitle: 'Hanh Trinh Ngan Ha',
  cinemaId: UUID_3,
  cinemaName: 'AURA Lang Dai Hoc',
  screenId: UUID_1,
  screenName: 'Phong 01',
  format: '2D' as const,
  startsAt: NOW_ISO,
  endsAt: SHOWTIME_END_ISO,
};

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
      showtime: SAMPLE_SHOWTIME_SUMMARY,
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
    expect(parsed.showtime).toEqual(SAMPLE_SHOWTIME_SUMMARY);
  });

  it('validates BookingShowtimeSummarySchema and strips unknown fields', () => {
    const parsed = BookingShowtimeSummarySchema.parse({
      ...SAMPLE_SHOWTIME_SUMMARY,
      extraInternalField: 'should-be-stripped',
    });
    expect(parsed).toEqual(SAMPLE_SHOWTIME_SUMMARY);
    expect('extraInternalField' in parsed).toBe(false);

    expect(
      BookingShowtimeSummarySchema.safeParse({
        ...SAMPLE_SHOWTIME_SUMMARY,
        id: 'not-a-uuid',
      }).success,
    ).toBe(false);

    expect(
      BookingShowtimeSummarySchema.safeParse({
        ...SAMPLE_SHOWTIME_SUMMARY,
        format: '4DX',
      }).success,
    ).toBe(false);

    expect(
      BookingShowtimeSummarySchema.safeParse({
        ...SAMPLE_SHOWTIME_SUMMARY,
        startsAt: 'invalid-datetime',
      }).success,
    ).toBe(false);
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
        showtime: SAMPLE_SHOWTIME_SUMMARY,
        status: 'confirmed',
        maskedCustomerName: 'L* M*** C',
        maskedCustomerEmail: 'gu***@example.com',
        maskedCustomerPhone: '090***8777',
        seatsTotalVnd: 95000,
        concessionsTotalVnd: 0,
        totalAmountVnd: 95000,
        confirmedAt: NOW_ISO,
        canManage: false,
        seats: [],
        concessions: [],
      }).success,
    ).toBe(true);

    const parsedManaged = PublicBookingLookupResponseSchema.parse({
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
      canManage: true,
      guestManageTokenHash: 'sha256_secret_hash',
      seats: [],
      concessions: [],
    });
    expect(parsedManaged.canManage).toBe(true);
    expect('guestManageTokenHash' in parsedManaged).toBe(false);

    expect(
      PublicBookingLookupResponseSchema.safeParse({
        bookingCode: 'CNM-8X4K2P9Q',
        showtimeId: UUID_1,
        cinemaId: UUID_2,
        showtime: SAMPLE_SHOWTIME_SUMMARY,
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
    ).toBe(false);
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
    const parsedReq = CheckInTicketRequestSchema.parse({
      showtimeId: UUID_1,
      ticketQrCode: '  QR-CNM-8X4K2P9Q-E5  ',
    });
    expect(parsedReq).toEqual({
      showtimeId: UUID_1,
      ticketQrCode: 'QR-CNM-8X4K2P9Q-E5',
    });

    expect(
      CheckInTicketRequestSchema.safeParse({ ticketQrCode: 'QR-CNM-8X4K2P9Q-E5' }).success,
    ).toBe(false);
    expect(
      CheckInTicketRequestSchema.safeParse({
        showtimeId: 'not-a-uuid',
        ticketQrCode: 'QR-CNM-8X4K2P9Q-E5',
      }).success,
    ).toBe(false);
    expect(
      CheckInTicketRequestSchema.safeParse({ showtimeId: UUID_1, ticketQrCode: 'short' }).success,
    ).toBe(false);
    expect(
      CheckInTicketRequestSchema.safeParse({ showtimeId: UUID_1, ticketQrCode: '        ' })
        .success,
    ).toBe(false);

    const parsedRes = CheckInTicketResponseSchema.parse({
      bookingCode: 'CNM-8X4K2P9Q',
      bookingSeatId: UUID_1,
      showtimeId: UUID_2,
      cinemaId: UUID_3,
      ticketQrCode: 'QR-CNM-8X4K2P9Q-E5',
      seatCode: 'E5',
      seatType: 'standard',
      customerName: 'Nguyen Van A',
      movieTitle: 'Hanh Trinh Ngan Ha',
      cinemaName: 'AURA Lang Dai Hoc',
      screenName: 'Phong 01',
      startsAt: NOW_ISO,
      checkedInAt: NOW_ISO,
      checkedInBy: UUID_3,
      checkedInByName: 'Staff Demo',
      guestManageTokenHash: 'secret_hash',
      passwordHash: 'secret_pw_hash',
    });
    expect(parsedRes.ticketQrCode).toBe('QR-CNM-8X4K2P9Q-E5');
    expect('guestManageTokenHash' in parsedRes).toBe(false);
    expect('passwordHash' in parsedRes).toBe(false);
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

  it('validates OccupancyReportQuerySchema filters and strips groupBy', () => {
    const minimal = OccupancyReportQuerySchema.parse({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(minimal).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });

    const fullWithExtraGroupBy = OccupancyReportQuerySchema.parse({
      from: '2026-12-01',
      to: '2026-12-31',
      cinemaId: UUID_1,
      movieId: UUID_2,
      groupBy: 'day',
    });
    expect(fullWithExtraGroupBy).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
      cinemaId: UUID_1,
      movieId: UUID_2,
    });
    expect('groupBy' in fullWithExtraGroupBy).toBe(false);

    expect(
      OccupancyReportQuerySchema.safeParse({
        from: '2026-12-20',
        to: '2026-12-01',
      }).success,
    ).toBe(false);

    expect(
      OccupancyReportQuerySchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-31',
        cinemaId: 'not-a-uuid',
      }).success,
    ).toBe(false);

    expect(
      OccupancyReportQuerySchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-31',
        movieId: 'not-a-uuid',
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
        totalShowtimes: 2,
        totalSeats: 30,
        totalSoldSeats: 3,
        averageOccupancyRate: 10,
        items: [
          {
            showtimeId: UUID_1,
            cinemaId: UUID_2,
            cinemaName: 'AURA Lang Dai Hoc',
            screenId: UUID_3,
            screenName: 'Phong 01',
            movieId: UUID_1,
            movieTitle: 'Hanh Trinh Ngan Ha',
            startsAt: NOW_ISO,
            totalSeats: 10,
            soldSeats: 1,
            occupancyRate: 10,
          },
          {
            showtimeId: UUID_2,
            cinemaId: UUID_2,
            cinemaName: 'AURA Lang Dai Hoc',
            screenId: UUID_1,
            screenName: 'Phong 02',
            movieId: UUID_1,
            movieTitle: 'Hanh Trinh Ngan Ha',
            startsAt: NOW_ISO,
            totalSeats: 20,
            soldSeats: 2,
            occupancyRate: 10,
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      OccupancyReportResponseSchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-31',
        totalShowtimes: 0,
        totalSeats: 0,
        totalSoldSeats: 0,
        averageOccupancyRate: 0,
        items: [],
      }).success,
    ).toBe(true);

    expect(
      OccupancyReportResponseSchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-31',
        totalShowtimes: 0,
        totalSeats: 0,
        totalSoldSeats: 0,
        averageOccupancyRate: 120,
        items: [],
      }).success,
    ).toBe(false);

    expect(
      OccupancyReportResponseSchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-31',
        averageOccupancyRate: 10,
        items: [],
      }).success,
    ).toBe(false);

    expect(
      OccupancyReportResponseSchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-31',
        totalShowtimes: -1,
        totalSeats: 0,
        totalSoldSeats: 0,
        averageOccupancyRate: 0,
        items: [],
      }).success,
    ).toBe(false);

    expect(
      OccupancyReportResponseSchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-31',
        totalShowtimes: 1,
        totalSeats: 10,
        totalSoldSeats: 1,
        averageOccupancyRate: 10,
        items: [
          {
            showtimeId: UUID_1,
            cinemaId: UUID_2,
            cinemaName: 'AURA Lang Dai Hoc',
            screenId: UUID_3,
            screenName: 'Phong 01',
            movieId: UUID_1,
            movieTitle: 'Hanh Trinh Ngan Ha',
            startsAt: NOW_ISO,
            totalSeats: 10,
            soldSeats: 11,
            occupancyRate: 101,
          },
        ],
      }).success,
    ).toBe(false);
  });

  it('validates AttendeeCheckInStatusSchema and ShowtimeAttendeeListQuerySchema', () => {
    expect(AttendeeCheckInStatusSchema.safeParse('not_checked_in').success).toBe(true);
    expect(AttendeeCheckInStatusSchema.safeParse('checked_in').success).toBe(true);
    expect(AttendeeCheckInStatusSchema.safeParse('all').success).toBe(false);
    expect(AttendeeCheckInStatusSchema.safeParse('unknown').success).toBe(false);

    const defaults = ShowtimeAttendeeListQuerySchema.parse({});
    expect(defaults).toEqual({ page: 1, pageSize: 20 });

    const filtered = ShowtimeAttendeeListQuerySchema.parse({
      page: '2',
      pageSize: '1',
      status: 'checked_in',
      q: '  Nguyen  ',
    });
    expect(filtered).toEqual({
      page: 2,
      pageSize: 1,
      status: 'checked_in',
      q: 'Nguyen',
    });

    expect(ShowtimeAttendeeListQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
    expect(ShowtimeAttendeeListQuerySchema.safeParse({ page: 0 }).success).toBe(false);
    expect(ShowtimeAttendeeListQuerySchema.safeParse({ q: '   ' }).success).toBe(false);
    expect(ShowtimeAttendeeListQuerySchema.safeParse({ status: 'pending' }).success).toBe(false);
  });

  it('validates ShowtimeAttendeesResponseSchema and strips sensitive fields', () => {
    const parsed = ShowtimeAttendeesResponseSchema.parse({
      showtimeId: UUID_1,
      cinemaId: UUID_2,
      summary: {
        totalValidTickets: 3,
        checkedInCount: 1,
        notCheckedInCount: 2,
      },
      data: [
        {
          bookingSeatId: UUID_1,
          bookingId: UUID_2,
          bookingCode: 'CNM-8X4K2P9Q',
          seatId: UUID_3,
          seatCode: 'A1',
          seatType: 'standard',
          ticketQrCode: 'QR-CNM-8X4K2P9Q-A1',
          customerName: 'Nguyen Van A',
          customerEmail: 'a@example.com',
          customerPhone: '0901234567',
          checkInStatus: 'checked_in',
          checkedInAt: NOW_ISO,
          checkedInBy: UUID_3,
          checkedInByName: 'Staff Demo',
          bookingConfirmedAt: NOW_ISO,
          guestManageTokenHash: 'secret_hash',
          passwordHash: 'secret_pw_hash',
        },
      ],
      pagination: {
        page: 1,
        pageSize: 1,
        totalItems: 3,
        totalPages: 3,
      },
    });

    expect(parsed.data).toHaveLength(1);
    expect('guestManageTokenHash' in parsed.data[0]!).toBe(false);
    expect('passwordHash' in parsed.data[0]!).toBe(false);

    expect(
      ShowtimeAttendeesResponseSchema.safeParse({
        showtimeId: UUID_1,
        cinemaId: UUID_2,
        summary: {
          totalValidTickets: -1,
          checkedInCount: 0,
          notCheckedInCount: 0,
        },
        data: [],
        pagination: {
          page: 1,
          pageSize: 20,
          totalItems: 0,
          totalPages: 0,
        },
      }).success,
    ).toBe(false);
  });

  it('allows movieTitle up to 255 characters in booking and check-in responses', () => {
    const baseCheckIn = {
      bookingCode: 'CNM-8X4K2P9Q',
      bookingSeatId: UUID_1,
      showtimeId: UUID_2,
      cinemaId: UUID_3,
      ticketQrCode: 'TKT-9F8E7D6C5B4A39281726354453627180',
      seatCode: 'E5',
      seatType: 'standard' as const,
      customerName: 'Nguyen Van A',
      cinemaName: 'AURA Lang Dai Hoc',
      screenName: 'Phong 01',
      startsAt: NOW_ISO,
      checkedInAt: NOW_ISO,
      checkedInBy: UUID_1,
      checkedInByName: 'Staff Demo',
    };

    for (const length of [200, 201, 255]) {
      const title = 'A'.repeat(length);
      expect(
        BookingShowtimeSummarySchema.safeParse({
          ...SAMPLE_SHOWTIME_SUMMARY,
          movieTitle: title,
        }).success,
      ).toBe(true);
      expect(
        CheckInTicketResponseSchema.safeParse({
          ...baseCheckIn,
          movieTitle: title,
        }).success,
      ).toBe(true);
    }

    const tooLongTitle = 'A'.repeat(256);
    expect(
      BookingShowtimeSummarySchema.safeParse({
        ...SAMPLE_SHOWTIME_SUMMARY,
        movieTitle: tooLongTitle,
      }).success,
    ).toBe(false);
    expect(
      CheckInTicketResponseSchema.safeParse({
        ...baseCheckIn,
        movieTitle: tooLongTitle,
      }).success,
    ).toBe(false);
  });
});
