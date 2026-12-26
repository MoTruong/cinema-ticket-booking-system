import type { SeatType } from '../contexts/booking-reducer';
import type { AccountBooking } from './auth-types';
import type { GuestBookingResponse } from './catalog-api';

/** Mirrors BOOKING_STATUSES in @ctbs/shared. */
export type BookingStatus = 'pending_payment' | 'confirmed' | 'cancelled' | 'expired' | 'refunded';

export interface ShowtimeSummaryMeta {
  movieTitle?: string;
  cinemaName?: string;
  screenName?: string;
  startsAt?: string;
}

/**
 * BookingSchema from @ctbs/shared enriched with showtime metadata for display.
 */
export interface CustomerBooking {
  bookingCode: string;
  status: BookingStatus;
  movieTitle: string;
  cinemaName: string;
  roomName: string;
  startsAt: string;
  seats: {
    seatCode: string;
    seatType: SeatType;
    unitPriceVnd: number;
    ticketQrCode: string | null;
  }[];
  concessions: { itemName: string; quantity: number; unitPriceVnd: number; lineTotalVnd: number }[];
  seatsTotalVnd: number;
  concessionsTotalVnd: number;
  totalAmountVnd: number;
  createdAt: string;
}

/** Map API AccountBooking payload to CustomerBooking UI shape. */
export function toCustomerBooking(
  b: AccountBooking,
  showtimeMeta?: ShowtimeSummaryMeta,
): CustomerBooking {
  const seats = (b.seats ?? []).map((s) => {
    const seatCode =
      s.seatCode ??
      (s.rowLabel != null && s.seatNumber != null ? `${s.rowLabel}${s.seatNumber}` : '—');
    const unitPriceVnd = s.unitPriceVnd ?? s.priceVnd ?? 0;
    return {
      seatCode,
      seatType: s.seatType,
      unitPriceVnd,
      ticketQrCode: s.ticketQrCode ?? (b.status === 'confirmed' ? (b.qrToken ?? null) : null),
    };
  });
  const concessions = (b.concessions ?? []).map((c) => ({
    itemName: c.itemName ?? c.name ?? 'Combo',
    quantity: c.quantity,
    unitPriceVnd: c.unitPriceVnd,
    lineTotalVnd: c.lineTotalVnd ?? c.totalPriceVnd ?? c.quantity * c.unitPriceVnd,
  }));
  const seatsTotalVnd = b.seatsTotalVnd ?? seats.reduce((sum, s) => sum + s.unitPriceVnd, 0);
  const concessionsTotalVnd =
    b.concessionsTotalVnd ?? concessions.reduce((sum, c) => sum + c.lineTotalVnd, 0);
  const status: BookingStatus =
    b.status === 'checked_in' ? 'confirmed' : (b.status as BookingStatus);

  return {
    bookingCode: b.bookingCode,
    status,
    movieTitle: showtimeMeta?.movieTitle ?? b.showtime?.movieTitle ?? `Đơn ${b.bookingCode}`,
    cinemaName: showtimeMeta?.cinemaName ?? b.showtime?.cinemaName ?? 'Aura Cinema',
    roomName: showtimeMeta?.screenName ?? b.showtime?.screenName ?? 'Phòng chiếu',
    startsAt: showtimeMeta?.startsAt ?? b.showtime?.startsAt ?? '',
    seats,
    concessions,
    seatsTotalVnd,
    concessionsTotalVnd,
    totalAmountVnd: b.totalAmountVnd,
    createdAt: b.createdAt,
  };
}

/** Map API PublicBookingLookupResponse / GuestBookingResponse into GuestBooking UI shape. */
export function toGuestBooking(
  raw: GuestBookingResponse,
  showtimeMeta?: ShowtimeSummaryMeta,
): CustomerBooking & {
  contactEmail?: string;
  contactPhone?: string;
  showtimeId?: string;
  canManage: boolean;
} {
  const isConfirmed = raw.status === 'confirmed';
  const seats = (raw.seats ?? []).map((s) => ({
    seatCode: s.seatCode ?? `${s.rowLabel ?? ''}${s.seatNumber ?? ''}`,
    seatType: s.seatType,
    unitPriceVnd: s.unitPriceVnd ?? s.priceVnd ?? 0,
    ticketQrCode: isConfirmed ? (s.ticketQrCode ?? null) : null,
  }));
  const concessions = (raw.concessions ?? []).map((c) => ({
    itemName: c.itemName ?? c.name ?? 'Combo',
    quantity: c.quantity,
    unitPriceVnd: c.unitPriceVnd,
    lineTotalVnd: c.lineTotalVnd ?? c.totalPriceVnd ?? c.quantity * c.unitPriceVnd,
  }));
  const seatsTotalVnd = raw.seatsTotalVnd ?? seats.reduce((sum, s) => sum + s.unitPriceVnd, 0);
  const concessionsTotalVnd =
    raw.concessionsTotalVnd ?? concessions.reduce((sum, c) => sum + c.lineTotalVnd, 0);
  const startsAt = showtimeMeta?.startsAt ?? raw.showtime?.startsAt ?? raw.startsAt ?? '';

  return {
    bookingCode: raw.bookingCode,
    showtimeId: raw.showtimeId,
    status: raw.status as BookingStatus,
    movieTitle:
      showtimeMeta?.movieTitle ??
      raw.movieTitle ??
      raw.showtime?.movieTitle ??
      `Đơn ${raw.bookingCode}`,
    cinemaName:
      showtimeMeta?.cinemaName ?? raw.cinemaName ?? raw.showtime?.cinemaName ?? 'Aura Cinema',
    roomName:
      showtimeMeta?.screenName ??
      raw.roomName ??
      raw.screenName ??
      raw.showtime?.screenName ??
      'Phòng chiếu',
    startsAt,
    seats,
    concessions,
    seatsTotalVnd,
    concessionsTotalVnd,
    totalAmountVnd: raw.totalAmountVnd,
    createdAt: raw.createdAt ?? raw.confirmedAt ?? '',
    contactEmail: raw.maskedCustomerEmail ?? raw.contactEmail,
    contactPhone: raw.maskedCustomerPhone ?? raw.contactPhone,
    canManage: Boolean(raw.canManage),
  };
}
