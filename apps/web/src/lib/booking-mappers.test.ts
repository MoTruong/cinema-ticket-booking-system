import { describe, expect, it } from 'vitest';
import { toCustomerBooking, toGuestBooking } from './booking-mappers';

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
});
