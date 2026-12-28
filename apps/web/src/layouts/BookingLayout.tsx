import { Link, Navigate, Outlet, useLocation, useParams } from 'react-router';
import { BookingNav } from '@/components/booking/BookingNav';
import { BOOKING_CONTAINER } from '@/components/booking/layout';
import { AgeRatingBadge, MoviePoster } from '@/components/movie/MovieCard';
import { BookingProvider, useBooking } from '@/contexts/booking-context';
import { useMovieDetailQuery, useShowtimeDetailQuery } from '@/hooks/use-catalog';
import { formatVnShowtime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { vnDateKey } from '@/lib/vn-time';

const STEP_PATHS = ['seats', 'combos', 'checkout', 'payment'];
const BACK_LINKS = [
  { to: 'seats', label: 'Quay lại chọn ghế' },
  { to: 'combos', label: 'Quay lại bắp nước' },
  { to: 'checkout', label: 'Quay lại xác nhận thông tin' },
];

function BookingShell() {
  const { showtimeId = '' } = useParams();
  const { pathname } = useLocation();
  const { state } = useBooking();
  const step = STEP_PATHS.indexOf(pathname.split('/').filter(Boolean).pop() ?? '');

  const showtimeQuery = useShowtimeDetailQuery(showtimeId);
  const showtime = showtimeQuery.data;
  const movieQuery = useMovieDetailQuery(showtime?.movieId ?? '');
  const movie = movieQuery.data;

  if (showtimeQuery.isLoading || (showtime && movieQuery.isLoading)) {
    return (
      <div className={cn(BOOKING_CONTAINER, 'py-6')} aria-busy="true">
        <div className="h-48 animate-pulse rounded-2xl bg-white/80" />
      </div>
    );
  }

  if (!showtime || !movie) {
    return (
      <div className={cn(BOOKING_CONTAINER, 'py-6')}>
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
      </div>
    );
  }

  // The hold starts at seat confirm, so later steps without one (refresh, deep link) restart at seats
  if (step > 0 && (!state.holdExpiresAt || state.selectedSeats.length === 0)) {
    return <Navigate to="seats" replace />;
  }

  const back =
    step > 0
      ? BACK_LINKS[step - 1]!
      : {
          to: `/showtimes?cinemaId=${showtime.cinemaId}&date=${vnDateKey(showtime.startsAt)}`,
          label: 'Quay lại chọn suất chiếu',
        };

  return (
    <div className="flex-1 bg-[#f4efff]">
      <BookingNav backTo={back.to} backLabel={back.label} step={step}>
        {step <= 1 && (
          <>
            <div className="h-10 w-px shrink-0 bg-gray-200" />
            <div className="h-14 w-10 shrink-0 overflow-hidden rounded">
              <MoviePoster movie={movie} className="h-full object-cover" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-gray-900">{movie.title}</span>
                <AgeRatingBadge rating={movie.ageRating} className="shrink-0 px-1 text-[10px]" />
              </div>
              <p className="text-xs text-gray-500">
                {showtime.cinemaName} · {showtime.screenName} · {showtime.format}
                {movie.subtitle && ` ${movie.subtitle}`}
              </p>
              <p className="text-xs font-medium text-gray-700">
                {formatVnShowtime(showtime.startsAt)}
              </p>
            </div>
          </>
        )}
      </BookingNav>
      <div className={cn(BOOKING_CONTAINER, 'py-6')}>
        <Outlet />
      </div>
    </div>
  );
}

/** `/booking/:showtimeId` — the booking cart lives only inside this subtree. */
export function Component() {
  const { showtimeId } = useParams();
  return (
    <BookingProvider showtimeId={showtimeId}>
      <BookingShell />
    </BookingProvider>
  );
}
