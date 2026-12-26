import { describe, expect, it } from 'vitest';
import { toCustomerBooking, toGuestBooking } from './booking-mappers';
import { formatVnTime } from './format';

describe('booking-mappers', () => {
  it('maps AccountBooking API fields including ticketQrCode, itemName, lineTotalVnd and showtimeMeta', () => {
    const result = toCustomerBooking(
      {
        id: 'b1',
        bookingCode: 'CNM-123456',
        showtimeId: 'st1',
        userId: 'u1',
        status: 'confirmed',
        seatsTotalVnd: 190000,
        concessionsTotalVnd: 89000,
        totalAmountVnd: 279000,
        cancelledAt: null,
        createdAt: '2026-12-15T10:00:00Z',
        updatedAt: '2026-12-15T10:01:00Z',
        seats: [
          {
            id: 'bs1',
            seatId: 'seat1',
            seatCode: 'E5',
            seatType: 'vip',
            unitPriceVnd: 95000,
            ticketQrCode: 'QR-CNM-123456-E5',
          },
          {
            id: 'bs2',
            seatId: 'seat2',
            seatCode: 'E6',
            seatType: 'vip',
            unitPriceVnd: 95000,
            ticketQrCode: 'QR-CNM-123456-E6',
          },
        ],
        concessions: [
          {
            id: 'bc1',
            concessionItemId: 'c1',
            itemName: 'Combo Solo',
            quantity: 1,
            unitPriceVnd: 89000,
            lineTotalVnd: 89000,
          },
        ],
      },
      {
        movieTitle: 'Hành Trình Ngân Hà',
        cinemaName: 'AURA Thủ Đức',
        screenName: 'Phòng 01 - IMAX',
        startsAt: '2026-12-20T19:30:00+07:00',
      },
    );

    expect(result.movieTitle).toBe('Hành Trình Ngân Hà');
    expect(result.cinemaName).toBe('AURA Thủ Đức');
    expect(result.roomName).toBe('Phòng 01 - IMAX');
    expect(result.seats[0]).toMatchObject({
      seatCode: 'E5',
      unitPriceVnd: 95000,
      ticketQrCode: 'QR-CNM-123456-E5',
    });
    expect(result.concessions[0]).toEqual({
      itemName: 'Combo Solo',
      quantity: 1,
      unitPriceVnd: 89000,
      lineTotalVnd: 89000,
    });
  });

  it('uses inline showtime summary (19:30 VN) instead of createdAt (09:01 VN)', () => {
    const result = toCustomerBooking({
      id: 'b2',
      bookingCode: 'CNM-TIME1930',
      showtimeId: 'st2',
      userId: 'u1',
      status: 'confirmed',
      totalAmountVnd: 95000,
      cancelledAt: null,
      createdAt: '2026-12-24T02:01:00Z',
      updatedAt: '2026-12-24T02:01:00Z',
      showtime: {
        id: 'st2',
        movieId: 'm2',
        movieTitle: 'Mẹ Mìn',
        cinemaId: 'c1',
        cinemaName: 'AURA Làng Đại Học',
        screenId: 'sc1',
        screenName: 'Phòng 02',
        format: '2D',
        startsAt: '2026-12-24T12:30:00Z',
        endsAt: '2026-12-24T14:40:00Z',
      },
      seats: [],
      concessions: [],
    });

    expect(result.movieTitle).toBe('Mẹ Mìn');
    expect(result.cinemaName).toBe('AURA Làng Đại Học');
    expect(result.roomName).toBe('Phòng 02');
    expect(result.startsAt).toBe('2026-12-24T12:30:00Z');
    expect(formatVnTime(result.startsAt)).toBe('19:30');
    expect(formatVnTime(result.startsAt)).not.toBe(formatVnTime(result.createdAt));
  });

  it('never falls back to createdAt when showtime metadata is missing in toCustomerBooking', () => {
    const result = toCustomerBooking({
      id: 'b3',
      bookingCode: 'CNM-NOSHOW',
      showtimeId: 'st3',
      userId: 'u1',
      status: 'confirmed',
      totalAmountVnd: 75000,
      cancelledAt: null,
      createdAt: '2026-12-24T02:01:00Z',
      updatedAt: '2026-12-24T02:01:00Z',
      seats: [],
      concessions: [],
    });

    expect(result.startsAt).toBe('');
    expect(result.createdAt).toBe('2026-12-24T02:01:00Z');
    expect(result.movieTitle).toBe('Đơn CNM-NOSHOW');
  });

  it('lets explicit showtimeMeta override inline showtime summary', () => {
    const result = toCustomerBooking(
      {
        id: 'b4',
        bookingCode: 'CNM-OVERRIDE',
        showtimeId: 'st4',
        userId: 'u1',
        status: 'confirmed',
        totalAmountVnd: 75000,
        cancelledAt: null,
        createdAt: '2026-12-24T02:01:00Z',
        updatedAt: '2026-12-24T02:01:00Z',
        showtime: {
          id: 'st4',
          movieId: 'm4',
          movieTitle: 'Inline Movie',
          cinemaName: 'Inline Cinema',
          screenName: 'Inline Room',
          format: '2D',
          startsAt: '2026-12-24T10:00:00Z',
        },
        seats: [],
        concessions: [],
      },
      {
        movieTitle: 'Override Movie',
        cinemaName: 'Override Cinema',
        screenName: 'Override Room',
        startsAt: '2026-12-24T12:30:00Z',
      },
    );

    expect(result.movieTitle).toBe('Override Movie');
    expect(result.cinemaName).toBe('Override Cinema');
    expect(result.roomName).toBe('Override Room');
    expect(result.startsAt).toBe('2026-12-24T12:30:00Z');
  });

  it('maps PublicBookingLookupResponse masked fields and showtimeMeta into GuestBooking', () => {
    const guest = toGuestBooking(
      {
        bookingCode: 'CNM-GUEST1',
        showtimeId: 'st1',
        cinemaId: 'c1',
        status: 'confirmed',
        maskedCustomerName: 'N***** V** A',
        maskedCustomerEmail: 'gu***@example.com',
        maskedCustomerPhone: '090***4567',
        seatsTotalVnd: 75000,
        concessionsTotalVnd: 0,
        totalAmountVnd: 75000,
        confirmedAt: '2026-12-15T12:00:00Z',
        seats: [
          {
            seatCode: 'A1',
            seatType: 'standard',
            unitPriceVnd: 75000,
            ticketQrCode: 'QR-CNM-GUEST1-A1',
          },
        ],
        concessions: [],
      },
      {
        movieTitle: 'Mẹ Mìn',
        cinemaName: 'AURA Tân Phú',
        screenName: 'Phòng 02',
        startsAt: '2026-12-22T20:00:00+07:00',
      },
    );

    expect(guest.contactEmail).toBe('gu***@example.com');
    expect(guest.contactPhone).toBe('090***4567');
    expect(guest.movieTitle).toBe('Mẹ Mìn');
    expect(guest.startsAt).toBe('2026-12-22T20:00:00+07:00');
    expect(guest.seats[0]?.ticketQrCode).toBe('QR-CNM-GUEST1-A1');
  });

  it('reads inline showtime from GuestBookingResponse and never falls back to confirmedAt or createdAt', () => {
    const withInline = toGuestBooking({
      bookingCode: 'CNM-GUEST2',
      showtimeId: 'st5',
      status: 'confirmed',
      confirmedAt: '2026-12-24T02:05:00Z',
      createdAt: '2026-12-24T02:01:00Z',
      totalAmountVnd: 95000,
      showtime: {
        movieTitle: 'Hành Trình Ngân Hà',
        cinemaName: 'AURA Bến Thành',
        screenName: 'Phòng IMAX',
        startsAt: '2026-12-24T12:30:00Z',
      },
      seats: [],
      concessions: [],
    });
    expect(withInline.movieTitle).toBe('Hành Trình Ngân Hà');
    expect(withInline.cinemaName).toBe('AURA Bến Thành');
    expect(withInline.roomName).toBe('Phòng IMAX');
    expect(withInline.startsAt).toBe('2026-12-24T12:30:00Z');
    expect(formatVnTime(withInline.startsAt)).toBe('19:30');

    const missingShowtime = toGuestBooking({
      bookingCode: 'CNM-GUEST3',
      showtimeId: 'st6',
      status: 'confirmed',
      confirmedAt: '2026-12-24T02:05:00Z',
      createdAt: '2026-12-24T02:01:00Z',
      totalAmountVnd: 95000,
      seats: [],
      concessions: [],
    });
    expect(missingShowtime.startsAt).toBe('');
    expect(missingShowtime.createdAt).toBe('2026-12-24T02:01:00Z');
  });

  it('maps legacy checked_in status to confirmed and computes fallback seat/concession totals', () => {
    const result = toCustomerBooking({
      id: 'b5',
      bookingCode: 'CNM-LEGACY',
      showtimeId: 'st7',
      userId: 'u1',
      status: 'checked_in',
      qrToken: 'TKT-LEGACY-QR',
      totalAmountVnd: 220000,
      cancelledAt: null,
      createdAt: '2026-12-24T02:01:00Z',
      updatedAt: '2026-12-24T02:01:00Z',
      seats: [
        {
          id: 's1',
          seatId: 'seat-a1',
          rowLabel: 'B',
          seatNumber: 4,
          seatType: 'vip',
          priceVnd: 125000,
        },
      ],
      concessions: [
        {
          id: 'c1',
          concessionItemId: 'item-1',
          name: 'Combo Đôi',
          quantity: 1,
          unitPriceVnd: 95000,
        },
      ],
    });

    expect(result.status).toBe('confirmed');
    expect(result.seats[0]).toEqual({
      seatCode: 'B4',
      seatType: 'vip',
      unitPriceVnd: 125000,
      ticketQrCode: null,
    });
    expect(result.concessions[0]).toEqual({
      itemName: 'Combo Đôi',
      quantity: 1,
      unitPriceVnd: 95000,
      lineTotalVnd: 95000,
    });
    expect(result.seatsTotalVnd).toBe(125000);
    expect(result.concessionsTotalVnd).toBe(95000);
  });

  it('suppresses booking-level qrToken fallback for non-confirmed bookings', () => {
    const cancelled = toCustomerBooking({
      id: 'b6',
      bookingCode: 'CNM-CANCEL',
      showtimeId: 'st8',
      userId: 'u1',
      status: 'cancelled',
      qrToken: 'TKT-MUST-NOT-LEAK',
      totalAmountVnd: 75000,
      cancelledAt: '2026-12-24T03:00:00Z',
      createdAt: '2026-12-24T02:01:00Z',
      updatedAt: '2026-12-24T03:00:00Z',
      seats: [
        {
          id: 's2',
          seatId: 'seat-a2',
          seatCode: 'A2',
          seatType: 'standard',
          unitPriceVnd: 75000,
        },
      ],
      concessions: [],
    });

    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.seats[0]?.ticketQrCode).toBeNull();
  });
});
