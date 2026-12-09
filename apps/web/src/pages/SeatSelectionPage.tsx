import { Fragment, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { AgeRatingBadge, MoviePoster } from '@/components/movie/MovieCard';
import {
  SeatMap,
  type CoupleSeat,
  type RegularRow,
  type RegularSeat,
  type SeatRow,
} from '@/components/seat-map/SeatMap';
import { useBooking } from '@/contexts/booking-context';
import type { SeatType } from '@/contexts/booking-reducer';
import { findMovie, findShowtime } from '@/data/catalog.mock';
import { formatVnShowtime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { vnDateKey } from '@/lib/vn-time';

// shortcut: fixed layout and sold seats for every showtime; replace with GET /showtimes/:id/seats
// (ShowtimeSeatItem) once the seat-map query hook exists
const SOLD_SEATS = new Set(['D08', 'D03', 'F07']);
const VIP_ROWS = new Set(['D', 'E']);
const ROWS: SeatRow[] = [
  ...['A', 'B', 'C', 'D', 'E', 'F'].map((letter): RegularRow => ({
    letter,
    type: VIP_ROWS.has(letter) ? 'vip' : 'standard',
    seats: Array.from({ length: 12 }, (_, i): RegularSeat => {
      const col = 12 - i;
      const id = `${letter}${String(col).padStart(2, '0')}`;
      return { id, col, status: SOLD_SEATS.has(id) ? 'sold' : 'available' };
    }),
  })),
  {
    letter: 'G',
    type: 'couple',
    couples: ['G12-11', 'G10-09', 'G08-07', 'G06-05', 'G04-03', 'G02-01'].map((id): CoupleSeat => ({
      id,
      status: 'available',
    })),
  },
];

const SEAT_TYPES = new Map<string, SeatType>(
  ROWS.flatMap((row): [string, SeatType][] =>
    row.type === 'couple'
      ? row.couples.map((c) => [c.id, 'couple'])
      : row.seats.map((s) => [s.id, row.type]),
  ),
);

const STEPS = ['Chọn ghế', 'Bắp nước', 'Xác nhận thông tin', 'Thanh toán'];
const ACTIVE_STEP = 0;

export function Component() {
  const { showtimeId = '' } = useParams();
  const navigate = useNavigate();
  const { state, dispatch } = useBooking();

  useEffect(() => {
    dispatch({ type: 'INIT_SHOWTIME', showtimeId });
  }, [showtimeId, dispatch]);

  const showtime = findShowtime(showtimeId);
  const movie = showtime && findMovie(showtime.movieId);

  if (!showtime || !movie) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center shadow-sm">
        <h1 className="text-brand-dark text-xl font-bold">Không tìm thấy suất chiếu</h1>
        <p className="text-muted-foreground mt-2 text-sm">
          Suất chiếu này không tồn tại hoặc đã kết thúc.
        </p>
        <Link
          to="/showtimes"
          className="bg-brand hover:bg-brand-dark mt-5 inline-block rounded-xl px-6 py-2.5 text-sm font-semibold text-white transition-colors"
        >
          Xem lịch chiếu
        </Link>
      </div>
    );
  }

  // shortcut: prices derived from the showtime's minimum price until the seat-map API returns real ones
  const prices: Record<SeatType, number> = {
    standard: showtime.minPriceVnd,
    vip: showtime.minPriceVnd + 10000,
    couple: showtime.minPriceVnd * 2,
  };
  const selected = new Set(state.selectedSeats.map((s) => s.seatId));

  function handleToggle(seatId: string) {
    const type = SEAT_TYPES.get(seatId) ?? 'standard';
    dispatch({
      type: 'TOGGLE_SEAT',
      seat: { seatId, code: seatId, type, unitPrice: prices[type] },
    });
  }

  return (
    <div className="space-y-5">
      <Link
        to={`/showtimes?cinemaId=${showtime.cinemaId}&date=${vnDateKey(showtime.startsAt)}`}
        className="hover:text-brand inline-flex items-center gap-2 text-sm text-gray-600 transition-colors"
      >
        <span aria-hidden="true">←</span> Quay lại chọn suất chiếu
      </Link>

      {/* ── Movie info + confirm action ── */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <div className="w-16 shrink-0 overflow-hidden rounded-lg">
            <MoviePoster movie={movie} />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <AgeRatingBadge rating={movie.ageRating} className="self-start text-[11px]" />
            <h1 className="text-xl leading-tight font-bold text-gray-900">{movie.title}</h1>
            <p className="text-sm text-gray-500">
              {showtime.cinemaName} &middot; {showtime.screenName} &middot; {showtime.format}
              {movie.subtitle && ` ${movie.subtitle}`}
            </p>
            <p className="text-sm font-semibold text-gray-800">
              {formatVnShowtime(showtime.startsAt)}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={selected.size === 0}
          onClick={() => navigate('../combos')}
          className="bg-brand hover:bg-brand-dark shrink-0 rounded-xl px-6 py-2.5 text-sm font-semibold whitespace-nowrap text-white transition-colors disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500"
        >
          Xác nhận chỗ ngồi
        </button>
      </div>

      {/* ── Booking stepper ── */}
      <ol aria-label="Các bước đặt vé" className="flex items-start">
        {STEPS.map((step, i) => (
          <Fragment key={step}>
            <li
              className="flex flex-col items-center"
              aria-current={i === ACTIVE_STEP ? 'step' : undefined}
            >
              <span
                className={cn(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold',
                  i === ACTIVE_STEP
                    ? 'border-purple-600 bg-purple-600 text-white'
                    : 'border-gray-300 bg-white text-gray-500',
                )}
              >
                {i + 1}
              </span>
              <span
                className={cn(
                  'mt-1.5 w-16 text-center text-[11px] leading-tight md:w-20',
                  i === ACTIVE_STEP ? 'font-semibold text-purple-700' : 'text-gray-500',
                )}
              >
                {step}
              </span>
            </li>
            {i < STEPS.length - 1 && (
              <li aria-hidden className="mx-1 mt-[18px] h-px flex-1 bg-purple-200" />
            )}
          </Fragment>
        ))}
      </ol>

      {/* ── Seat map card ── */}
      <div className="overflow-x-auto rounded-2xl bg-white p-4 text-gray-900 shadow-sm md:p-6">
        <SeatMap rows={ROWS} prices={prices} selectedSeats={selected} onToggle={handleToggle} />
      </div>
    </div>
  );
}
