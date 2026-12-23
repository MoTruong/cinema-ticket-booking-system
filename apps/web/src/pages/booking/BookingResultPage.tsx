import { useQuery } from '@tanstack/react-query';
import { Check, Copy, Download, MapPin, CalendarDays, Monitor, Ticket } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { BOOKING_CONTAINER, TWO_COLUMN } from '@/components/booking/layout';
import { AgeRatingBadge, MoviePoster } from '@/components/movie/MovieCard';
import { useAuth } from '@/contexts/auth-context';
import type { CatalogMovie } from '@/data/catalog.mock';
import { useMyBookingDetailQuery } from '@/hooks/use-account';
import { useMovieDetailQuery, useShowtimeDetailQuery } from '@/hooks/use-catalog';
import { catalogApi } from '@/lib/catalog-api';
import { formatVnd, formatVnShowtime } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  SEAT_TYPE_LABELS,
  toCustomerBooking,
  toGuestBooking,
  type CustomerBooking,
} from '@/pages/account/booking-shared';

// shortcut: QR and barcode are visual art seeded from the real server ticketQrCode; render a
// scannable SVG matrix once a dedicated QR encoder package is added.
function pseudoBits(seed: string, n: number): boolean[] {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return Array.from({ length: n }, () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return (h & 1) === 1;
  });
}

const QR_SIZE = 25;

function FakeQr({ value }: { value: string }) {
  const N = QR_SIZE;
  const bits = pseudoBits(value, N * N);
  const cells: { x: number; y: number }[] = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const right = x >= N - 8;
      const bottom = y >= N - 8;
      const inFinder = (x < 8 || right) && (y < 8 || bottom) && !(right && bottom);
      let black: boolean;
      if (inFinder) {
        const fx = right ? x - (N - 7) : x;
        const fy = bottom ? y - (N - 7) : y;
        const inside = fx >= 0 && fx < 7 && fy >= 0 && fy < 7;
        black = inside && Math.max(Math.abs(fx - 3), Math.abs(fy - 3)) !== 2;
      } else {
        black = bits[y * N + x] ?? false;
      }
      if (black) cells.push({ x, y });
    }
  }
  return (
    <svg
      viewBox={`0 0 ${N} ${N}`}
      className="h-44 w-44"
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Mã QR vé ${value}`}
    >
      {cells.map(({ x, y }) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="black" />
      ))}
    </svg>
  );
}

function FakeBarcode({ value }: { value: string }) {
  const bits = pseudoBits(`bar-${value}`, 90);
  bits.splice(0, 3, true, false, true);
  bits.splice(-3, 3, true, false, true);
  return (
    <svg
      viewBox="0 0 90 20"
      preserveAspectRatio="none"
      className="h-12 w-full max-w-[340px]"
      shapeRendering="crispEdges"
      aria-hidden
    >
      {bits.map((b, i) => b && <rect key={i} x={i} y={0} width={1} height={20} fill="black" />)}
    </svg>
  );
}

export interface BookingResultViewProps {
  booking: CustomerBooking;
  movie: CatalogMovie | undefined;
  /** e.g. "2D · Phụ đề Việt"; omitted when the showtime is unknown. */
  formatLine?: string;
  email?: string;
  lookupHref?: string;
}

export function BookingResultView({
  booking,
  movie,
  formatLine,
  email,
  lookupHref,
}: BookingResultViewProps) {
  const [activeCode, setActiveCode] = useState(booking.seats[0]?.seatCode ?? '');
  const active = booking.seats.find((s) => s.seatCode === activeCode) ?? booking.seats[0];
  const ticketCode =
    active?.ticketQrCode ?? `CTBS-${booking.bookingCode}-${active?.seatCode ?? ''}`;
  const seatTypes = Object.entries(
    booking.seats.reduce<Record<string, number>>((acc, s) => {
      const label = SEAT_TYPE_LABELS[s.seatType];
      acc[label] = (acc[label] ?? 0) + 1;
      return acc;
    }, {}),
  )
    .map(([label, count]) => `${count} ghế ${label}`)
    .join(', ');

  return (
    <>
      <div className="mb-6 text-center md:mb-8">
        <div className="flex items-center justify-center gap-3 md:gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-green-100">
            <Check className="h-6 w-6 text-green-600" strokeWidth={2.5} aria-hidden />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 md:text-4xl">Thanh toán thành công</h1>
        </div>
        <p className="mt-3 break-words text-gray-500 md:text-lg">
          Vé điện tử đã được gửi đến {email || 'email của bạn'}.
        </p>
        {Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) && (
          <p className="mt-2 text-sm text-gray-500">
            Môi trường dev: mở Mailpit tại{' '}
            <a
              href="http://localhost:8025"
              target="_blank"
              rel="noreferrer"
              className="text-purple-700 underline"
            >
              http://localhost:8025
            </a>{' '}
            để xem email vé.
          </p>
        )}
      </div>

      <div className={cn(TWO_COLUMN, 'mx-auto max-w-6xl')}>
        <div className="min-w-0 flex-1">
          <section className="rounded-xl bg-white p-4 shadow-sm md:p-6">
            <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
              <Ticket className="h-6 w-6 shrink-0 text-purple-700" aria-hidden />
              <h2 className="text-xl font-bold text-gray-900">Vé điện tử</h2>
            </div>

            <div className="flex gap-4 border-b border-gray-100 py-4 md:gap-5">
              {movie && (
                <div className="h-24 w-20 shrink-0 overflow-hidden rounded-lg">
                  <MoviePoster movie={movie} className="h-full object-cover" />
                </div>
              )}
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="text-lg font-bold text-gray-900 md:text-xl">
                    {booking.movieTitle}
                  </span>
                  {movie && <AgeRatingBadge rating={movie.ageRating} className="shrink-0" />}
                </div>
                <div className="flex flex-col gap-2 text-sm text-gray-700 md:text-base">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-gray-500" aria-hidden />
                    {booking.cinemaName} · {booking.roomName}
                  </div>
                  <div className="flex items-center gap-2">
                    <CalendarDays className="h-4 w-4 shrink-0 text-gray-500" aria-hidden />
                    {formatVnShowtime(booking.startsAt)}
                  </div>
                  {formatLine && (
                    <div className="flex items-center gap-2">
                      <Monitor className="h-4 w-4 shrink-0 text-gray-500" aria-hidden />
                      {formatLine}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div
              role="group"
              aria-label="Chọn ghế để xem vé"
              className="flex flex-wrap gap-3 border-b border-gray-100 py-4"
            >
              {booking.seats.map((s) => (
                <button
                  key={s.seatCode}
                  type="button"
                  aria-pressed={s.seatCode === (active?.seatCode ?? activeCode)}
                  onClick={() => setActiveCode(s.seatCode)}
                  className={cn(
                    'min-w-20 rounded-lg border px-4 py-2 text-base font-semibold md:min-w-28',
                    s.seatCode === (active?.seatCode ?? activeCode)
                      ? 'border-purple-700 bg-purple-700 text-white'
                      : 'border-gray-300 bg-white text-gray-800',
                  )}
                >
                  {s.seatCode}
                </button>
              ))}
            </div>

            {active && (
              <div className="flex flex-col items-center gap-4 pt-5 sm:flex-row sm:gap-8">
                <div className="shrink-0 sm:px-4">
                  <FakeQr value={ticketCode} />
                </div>
                <div className="w-full min-w-0 border-gray-200 sm:w-auto sm:border-l sm:pl-8">
                  <p className="text-lg font-bold text-gray-900">
                    Ghế {active.seatCode} · {SEAT_TYPE_LABELS[active.seatType]}
                  </p>
                  <p className="mt-3 text-sm text-gray-500">Mã vé</p>
                  <div className="flex items-center gap-3">
                    <span className="text-2xl font-bold tracking-tight break-all text-gray-900 md:text-3xl">
                      {ticketCode}
                    </span>
                    <button
                      type="button"
                      aria-label="Sao chép mã vé"
                      onClick={() => navigator.clipboard?.writeText(ticketCode)}
                      className="text-gray-500 hover:text-purple-700"
                    >
                      <Copy className="h-5 w-5" aria-hidden />
                    </button>
                  </div>
                  <div className="mt-3">
                    <FakeBarcode value={ticketCode} />
                  </div>
                  <p className="mt-2 text-sm text-gray-500">
                    Đưa mã cho nhân viên tại cửa phòng chiếu.
                  </p>
                </div>
              </div>
            )}
          </section>

          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row sm:gap-4">
            <button
              type="button"
              // shortcut: prints the page; switch to a PDF download when the API serves one
              onClick={() => window.print()}
              className="bg-brand hover:bg-brand-dark flex w-full items-center justify-center gap-2 rounded-lg py-3 font-semibold text-white transition-colors sm:w-80"
            >
              <Download className="h-[18px] w-[18px]" aria-hidden />
              Tải vé điện tử
            </button>
            <Link
              to={lookupHref ?? '/'}
              className="border-brand text-brand w-full rounded-lg border bg-white py-3 text-center font-semibold sm:w-64"
            >
              {lookupHref ? 'Tra cứu / Quản lý vé' : 'Về trang chủ'}
            </Link>
          </div>
        </div>

        <section className="rounded-xl bg-white p-4 shadow-sm md:p-6 lg:w-96 lg:shrink-0">
          <h2 className="border-b border-gray-200 pb-4 text-xl font-bold text-gray-900">
            Thông tin đơn hàng
          </h2>

          <div className="flex items-center justify-between border-b border-gray-200 py-4">
            <span className="text-gray-700">Mã đơn hàng</span>
            <span className="font-bold text-gray-900">{booking.bookingCode}</span>
          </div>

          <div className="flex flex-col gap-4 border-b border-gray-200 py-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-gray-900">Vé xem phim</p>
                <p className="text-sm text-gray-500">
                  {seatTypes} · {booking.seats.map((s) => s.seatCode).join(', ')}
                </p>
              </div>
              <span className="shrink-0 text-gray-900 tabular-nums">
                {formatVnd(booking.seatsTotalVnd)}
              </span>
            </div>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-gray-900">Bắp nước</p>
                {booking.concessions.length === 0 ? (
                  <p className="text-sm text-gray-500">Không chọn</p>
                ) : (
                  booking.concessions.map((c) => (
                    <p key={c.itemName} className="text-sm text-gray-500">
                      {c.itemName} × {c.quantity}
                    </p>
                  ))
                )}
              </div>
              <span className="shrink-0 text-gray-900 tabular-nums">
                {formatVnd(booking.concessionsTotalVnd)}
              </span>
            </div>
          </div>

          <div className="flex items-start justify-between pt-4">
            <div>
              <p className="text-lg font-bold text-gray-900">Đã thanh toán</p>
              <p className="text-sm text-gray-500">Qua SePay</p>
            </div>
            <span className="text-2xl font-extrabold text-purple-700 tabular-nums">
              {formatVnd(booking.totalAmountVnd)}
            </span>
          </div>
        </section>
      </div>
    </>
  );
}

interface ResultState {
  booking?: CustomerBooking;
  email?: string;
  showtimeId?: string;
  guestManageToken?: string | null;
}

export function Component() {
  const { bookingCode = '' } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const { user } = useAuth();
  const fromPayment = (location.state ?? {}) as ResultState;
  const guestToken = fromPayment.guestManageToken ?? params.get('token') ?? undefined;

  const needsFetch = !fromPayment.booking && bookingCode.length > 0;
  const myDetailQuery = useMyBookingDetailQuery(needsFetch && user ? bookingCode : '');
  const guestLookupQuery = useQuery({
    queryKey: ['booking-result', 'guest', bookingCode, guestToken ?? ''],
    queryFn: () =>
      catalogApi.lookupGuestBooking({
        bookingCode,
        ...(guestToken ? { guestManageToken: guestToken } : {}),
      }),
    enabled: needsFetch && !user,
    retry: false,
  });

  const resolvedShowtimeId =
    fromPayment.showtimeId ??
    myDetailQuery.data?.showtimeId ??
    guestLookupQuery.data?.showtimeId ??
    '';

  const showtimeQuery = useShowtimeDetailQuery(resolvedShowtimeId);
  const showtime = showtimeQuery.data;
  const movieQuery = useMovieDetailQuery(showtime?.movieId ?? '');
  const movie = movieQuery.data;

  const showtimeMeta = {
    movieTitle: movie?.title,
    cinemaName: showtime?.cinemaName,
    screenName: showtime?.screenName,
    startsAt: showtime?.startsAt,
  };

  const booking =
    fromPayment.booking ??
    (myDetailQuery.data
      ? toCustomerBooking(myDetailQuery.data, showtimeMeta)
      : guestLookupQuery.data
        ? toGuestBooking(guestLookupQuery.data, showtimeMeta)
        : undefined);

  const isLoading = needsFetch && (user ? myDetailQuery.isLoading : guestLookupQuery.isLoading);

  const lookupHref = !user
    ? `/tickets/lookup?code=${encodeURIComponent(bookingCode)}${guestToken ? `&token=${encodeURIComponent(guestToken)}` : ''}`
    : undefined;

  return (
    <div className="flex-1 bg-[#f4efff]">
      <div className={cn(BOOKING_CONTAINER, 'py-6 md:py-10')}>
        {isLoading ? (
          <div
            className="mx-auto max-w-6xl space-y-4"
            aria-busy="true"
            aria-label="Đang tải đơn hàng"
          >
            <div className="mx-auto h-10 w-64 animate-pulse rounded-lg bg-white/80" />
            <div className="h-80 animate-pulse rounded-xl bg-white/80" />
          </div>
        ) : booking ? (
          <BookingResultView
            booking={booking}
            movie={movie}
            formatLine={showtime && [showtime.format, movie?.subtitle].filter(Boolean).join(' · ')}
            email={fromPayment.email}
            lookupHref={lookupHref}
          />
        ) : (
          <div className="mx-auto max-w-md rounded-xl bg-white p-8 text-center shadow-sm">
            <h1 className="text-lg font-bold text-gray-900">Không tìm thấy đơn hàng</h1>
            <p className="mt-1 text-sm text-gray-500">Mã đơn {bookingCode} không tồn tại.</p>
            <Link to="/tickets/lookup" className="mt-4 inline-block text-purple-700 underline">
              Tra cứu vé
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
