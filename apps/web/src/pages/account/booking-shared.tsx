import { Badge, type BadgeProps } from '@/components/ui/badge';
import type { SeatType } from '@/contexts/booking-reducer';
import { CINEMAS, MOVIES } from '@/data/catalog.mock';
import type { AccountBooking } from '@/lib/auth-types';

/** Map API AccountBooking payload to CustomerBooking UI shape. */
export function toCustomerBooking(b: AccountBooking): CustomerBooking {
  const seats = (b.seats ?? []).map((s) => {
    const raw = s as typeof s & { seatCode?: string; unitPriceVnd?: number };
    const seatCode =
      raw.seatCode ??
      (s.rowLabel != null && s.seatNumber != null ? `${s.rowLabel}${s.seatNumber}` : '—');
    const unitPriceVnd = raw.unitPriceVnd ?? s.priceVnd ?? 0;
    return {
      seatCode,
      seatType: s.seatType,
      unitPriceVnd,
      ticketQrCode:
        b.status === 'confirmed' ? (b.qrToken ?? `CTBS-${b.bookingCode}-${seatCode}`) : null,
    };
  });
  const concessions = (b.concessions ?? []).map((c) => ({
    itemName: c.name,
    quantity: c.quantity,
    unitPriceVnd: c.unitPriceVnd,
    lineTotalVnd: c.totalPriceVnd,
  }));
  const seatsTotalVnd = seats.reduce((sum, s) => sum + s.unitPriceVnd, 0);
  const concessionsTotalVnd = concessions.reduce((sum, c) => sum + c.lineTotalVnd, 0);
  const status: BookingStatus =
    b.status === 'checked_in' ? 'confirmed' : (b.status as BookingStatus);

  return {
    bookingCode: b.bookingCode,
    status,
    movieTitle: b.showtime?.movieTitle ?? `Đơn ${b.bookingCode}`,
    cinemaName: b.showtime?.cinemaName ?? 'Aura Cinema',
    roomName: b.showtime?.screenName ?? 'Phòng chiếu',
    startsAt: b.showtime?.startsAt ?? b.createdAt,
    seats,
    concessions,
    seatsTotalVnd,
    concessionsTotalVnd,
    totalAmountVnd: b.totalAmountVnd,
    createdAt: b.createdAt,
  };
}

/** Mirrors BOOKING_STATUSES in @ctbs/shared. */
export type BookingStatus = 'pending_payment' | 'confirmed' | 'cancelled' | 'expired' | 'refunded';

/**
 * BookingSchema from @ctbs/shared plus movieTitle/cinemaName/roomName/startsAt, which the
 * customer screens need but the schema does not carry yet (flagged for the API owner).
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

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  pending_payment: 'Chờ thanh toán',
  confirmed: 'Đã xác nhận',
  cancelled: 'Đã hủy',
  expired: 'Hết hạn',
  refunded: 'Đã hoàn tiền',
};

const STATUS_VARIANT: Record<BookingStatus, BadgeProps['variant']> = {
  pending_payment: 'secondary',
  confirmed: 'default',
  cancelled: 'outline',
  expired: 'outline',
  refunded: 'outline',
};

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{BOOKING_STATUS_LABELS[status]}</Badge>;
}

export const SEAT_TYPE_LABELS: Record<SeatType, string> = {
  standard: 'Thường',
  vip: 'VIP',
  couple: 'Đôi',
};

const SAMPLE_PRICES: Record<SeatType, number> = { standard: 75000, vip: 95000, couple: 180000 };

function sample(
  bookingCode: string,
  status: BookingStatus,
  movieId: string,
  cinemaId: string,
  startsAt: string,
  seats: [string, SeatType][],
  combos: [string, number, number][] = [],
): CustomerBooking {
  const seatRows = seats.map(([seatCode, seatType]) => ({
    seatCode,
    seatType,
    unitPriceVnd: SAMPLE_PRICES[seatType],
    ticketQrCode: status === 'confirmed' ? `CTBS-${bookingCode}-${seatCode}` : null,
  }));
  const concessions = combos.map(([itemName, quantity, unitPriceVnd]) => ({
    itemName,
    quantity,
    unitPriceVnd,
    lineTotalVnd: quantity * unitPriceVnd,
  }));
  const seatsTotalVnd = seatRows.reduce((sum, s) => sum + s.unitPriceVnd, 0);
  const concessionsTotalVnd = concessions.reduce((sum, c) => sum + c.lineTotalVnd, 0);
  return {
    bookingCode,
    status,
    // names come from the shared web catalog so the account screens match the home/showtimes pages
    movieTitle: MOVIES.find((m) => m.id === movieId)?.title ?? movieId,
    cinemaName: CINEMAS.find((c) => c.id === cinemaId)?.name ?? cinemaId,
    roomName: 'Phòng 3',
    startsAt,
    seats: seatRows,
    concessions,
    seatsTotalVnd,
    concessionsTotalVnd,
    totalAmountVnd: seatsTotalVnd + concessionsTotalVnd,
    createdAt: '2026-12-10T08:15:00+07:00',
  };
}

// shortcut: inline sample data so the account screens render without an API;
// S2-15 replaces it with GET /bookings/me and GET /bookings/:bookingCode queries
export const SAMPLE_BOOKINGS: CustomerBooking[] = [
  sample(
    'CS7K2M9Q',
    'confirmed',
    'con-mat-thu-ba',
    'ben-thanh',
    '2026-12-20T19:30:00+07:00',
    [
      ['E5', 'vip'],
      ['E6', 'vip'],
    ],
    [['Combo Đôi', 1, 109000]],
  ),
  sample('CS3H8P1L', 'pending_payment', 'bat-ca-ba-tay', 'tan-phu', '2026-12-18T21:00:00+07:00', [
    ['C7', 'standard'],
  ]),
  sample(
    'CS9X4T6R',
    'confirmed',
    'trai-giam-hanh-phuc',
    'lang-dai-hoc',
    '2026-12-15T17:45:00+07:00',
    [['H3-4', 'couple']],
    [
      ['Bắp Phô Mai', 2, 59000],
      ['Nước Ngọt L', 2, 35000],
    ],
  ),
  sample('CS2B5N8W', 'cancelled', 'me-min', 'tan-binh', '2026-12-08T20:00:00+07:00', [
    ['A3', 'standard'],
    ['A4', 'standard'],
  ]),
  sample('CS6D1F3Z', 'expired', 'bat-ca-ba-tay', 'binh-chanh', '2026-12-05T18:30:00+07:00', [
    ['F9', 'standard'],
  ]),
  sample(
    'CS8J7V2C',
    'refunded',
    'trai-giam-hanh-phuc',
    'ben-thanh',
    '2026-12-01T19:00:00+07:00',
    [['D2', 'vip']],
    [['Combo Solo', 1, 79000]],
  ),
];
