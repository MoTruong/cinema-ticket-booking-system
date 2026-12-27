import { CalendarDays, Check, Clock, ExternalLink, Play, Share2, Ticket } from 'lucide-react';
import { Fragment, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AgeRatingBadge, MoviePoster } from '@/components/movie/MovieCard';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { CatalogCinema, CatalogMovie, CatalogShowtime } from '@/data/catalog.mock';
import {
  useCinemasQuery,
  useMovieDetailQuery,
  useMoviesQuery,
  useShowtimesQuery,
} from '@/hooks/use-catalog';
import {
  formatVnDate,
  formatVnDayMonth,
  formatVnTime,
  formatVnWeekday,
  formatVnd,
} from '@/lib/format';
import { ApiClientError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { nextVnDates } from '@/lib/vn-time';

interface MovieDetailViewProps {
  /** undefined once loaded means not found. */
  movie?: CatalogMovie;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  /** SSR page with Open Graph tags (GET /share/movies/:idOrSlug on the API). */
  shareUrl: string;
  dates: string[];
  date: string;
  onDateChange: (date: string) => void;
  cinemas: CatalogCinema[];
  cinemaId: string;
  onCinemaChange: (cinemaId: string) => void;
  /** Showtimes of this movie on `date`, already filtered by cinema. */
  showtimes: CatalogShowtime[];
  /** Sidebar list. */
  nowShowing: CatalogMovie[];
  /** Epoch ms; showtimes that already started are shown crossed out. */
  now: number;
}

function ShareButton({ url }: { url: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        onClick={() =>
          navigator.clipboard
            .writeText(url)
            .then(() => setStatus('copied'))
            .catch(() => setStatus('failed'))
            .finally(() => setTimeout(() => setStatus('idle'), 2000))
        }
      >
        {status === 'copied' ? (
          <Check className="h-4 w-4" aria-hidden />
        ) : (
          <Share2 className="h-4 w-4" aria-hidden />
        )}
        Chia sẻ
      </Button>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonVariants({ variant: 'outline' })}
      >
        <ExternalLink className="h-4 w-4" aria-hidden />
        Mở link chia sẻ
        <span className="sr-only">(mở tab mới)</span>
      </a>
      <span role="status" className="text-sm text-gray-600">
        {status === 'copied' && 'Đã sao chép link!'}
        {status === 'failed' && 'Không sao chép được, hãy dùng “Mở link chia sẻ”.'}
      </span>
    </div>
  );
}

// Object.groupBy needs lib ES2024; the web tsconfig targets ES2023
const groupBy = (items: CatalogShowtime[], key: (s: CatalogShowtime) => string) =>
  items.reduce<Record<string, CatalogShowtime[]>>((acc, s) => {
    (acc[key(s)] ??= []).push(s);
    return acc;
  }, {});

function ShowtimeList({ showtimes, now }: { showtimes: CatalogShowtime[]; now: number }) {
  if (showtimes.length === 0) {
    return <p className="py-8 text-center text-gray-500">Không có suất chiếu phù hợp.</p>;
  }

  return (
    <ul className="space-y-3">
      {Object.entries(groupBy(showtimes, (s) => s.cinemaName)).map(
        ([cinemaName, cinemaShowtimes]) => (
          <li key={cinemaName} className="rounded-2xl bg-white px-4 py-4 shadow-sm md:px-6">
            <h3 className="text-lg font-bold text-gray-900">{cinemaName}</h3>
            {Object.entries(groupBy(cinemaShowtimes, (s) => s.format)).map(([format, group]) => (
              <div key={format} className="mt-3">
                <p className="text-sm text-gray-600">
                  {format} · {group[0]!.screenName}
                </p>
                <div className="mt-2 flex flex-wrap gap-2 md:gap-3">
                  {group.map((s) =>
                    Date.parse(s.startsAt) <= now ? (
                      <span
                        key={s.id}
                        aria-label={`Suất ${formatVnTime(s.startsAt)} đã bắt đầu`}
                        className="w-[88px] cursor-not-allowed rounded-xl border border-gray-200 py-2 text-center text-lg text-gray-300 line-through"
                      >
                        {formatVnTime(s.startsAt)}
                      </span>
                    ) : (
                      <Link
                        key={s.id}
                        to={`/booking/${s.id}/seats`}
                        aria-label={`Đặt suất ${formatVnTime(s.startsAt)} ${format} tại ${cinemaName}, giá từ ${formatVnd(s.minPriceVnd)}`}
                        className="hover:border-brand focus-visible:ring-ring w-[88px] rounded-xl border border-gray-300 py-1.5 text-center transition-colors focus-visible:ring-2 focus-visible:outline-none"
                      >
                        <span className="block text-lg font-bold text-gray-900">
                          {formatVnTime(s.startsAt)}
                        </span>
                        <span className="block text-xs text-gray-500">
                          {formatVnd(s.minPriceVnd)}
                        </span>
                      </Link>
                    ),
                  )}
                </div>
              </div>
            ))}
          </li>
        ),
      )}
    </ul>
  );
}

/** Movie detail: trailer band, poster + info, share link, showtimes by date and cinema. */
export function MovieDetailView(props: MovieDetailViewProps) {
  const { movie } = props;

  if (props.isLoading) {
    return (
      <section aria-busy="true" aria-label="Đang tải thông tin phim" className="space-y-4">
        <div className="bg-muted aspect-video max-h-[420px] w-full animate-pulse rounded-2xl" />
        <div className="bg-muted h-10 w-1/2 animate-pulse rounded-md" />
        <div className="bg-muted h-40 animate-pulse rounded-xl" />
      </section>
    );
  }

  if (props.isError || !movie) {
    return (
      <Card role="alert" className="space-y-3 p-6 text-center">
        <p className="font-medium">
          {props.isError ? 'Không tải được thông tin phim.' : 'Không tìm thấy phim này.'}
        </p>
        {props.isError ? (
          <Button variant="outline" onClick={props.onRetry}>
            Thử lại
          </Button>
        ) : (
          <Link to="/movies" className={buttonVariants({ variant: 'outline' })}>
            Xem danh sách phim
          </Link>
        )}
      </Card>
    );
  }

  const sectionHeading = 'border-brand border-l-4 pl-3 text-2xl font-bold text-gray-900';
  const youtubeEmbedUrl = (() => {
    const raw = movie.trailerUrl;
    if (!raw) return null;
    try {
      const url = new URL(raw);
      if (url.hostname.includes('youtube.com')) {
        const id = url.searchParams.get('v');
        if (id) return `https://www.youtube.com/embed/${id}`;
        if (url.pathname.startsWith('/embed/')) return raw;
      }
      if (url.hostname === 'youtu.be') {
        const id = url.pathname.slice(1);
        if (id) return `https://www.youtube.com/embed/${id}`;
      }
    } catch {
      return null;
    }
    return null;
  })();

  return (
    <div>
      <section
        aria-label={`Trailer phim ${movie.title}`}
        className="relative grid aspect-video max-h-[75vh] w-full place-items-center overflow-hidden rounded-2xl bg-black"
      >
        {youtubeEmbedUrl ? (
          <iframe
            src={youtubeEmbedUrl}
            title={`Trailer phim ${movie.title}`}
            className="h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : movie.trailerUrl ? (
          <>
            {movie.posterUrl && (
              <img
                src={movie.posterUrl}
                alt=""
                className="absolute inset-0 h-full w-full object-cover opacity-40 blur-sm"
              />
            )}
            <a
              href={movie.trailerUrl}
              target="_blank"
              rel="noreferrer"
              className="relative flex flex-col items-center gap-3 text-white hover:opacity-90"
            >
              <span className="grid h-16 w-16 place-items-center rounded-full border-2 border-white/80 bg-white/10 md:h-20 md:w-20">
                <Play className="ml-1 h-8 w-8" aria-hidden />
              </span>
              <p className="text-sm font-semibold underline md:text-base">Xem trailer</p>
            </a>
          </>
        ) : (
          <>
            {movie.posterUrl && (
              <img
                src={movie.posterUrl}
                alt=""
                className="absolute inset-0 h-full w-full object-cover opacity-40 blur-sm"
              />
            )}
            <div className="relative flex flex-col items-center gap-3 text-white">
              <span className="grid h-16 w-16 place-items-center rounded-full border-2 border-white/80 bg-white/10 md:h-20 md:w-20">
                <Play className="ml-1 h-8 w-8" aria-hidden />
              </span>
              <p className="text-sm font-semibold md:text-base">Trailer sắp ra mắt</p>
            </div>
          </>
        )}
      </section>

      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <div className="flex flex-col gap-6 sm:flex-row md:gap-10">
            {/* relative so the poster paints above the trailer band it overlaps */}
            <div className="relative w-44 shrink-0 self-start overflow-hidden rounded-lg border-4 border-white shadow-2xl sm:w-52 md:-mt-36 md:w-64">
              <MoviePoster movie={movie} />
            </div>

            <div className="min-w-0 space-y-4">
              <h1 className="flex flex-wrap items-center gap-3 text-3xl font-bold text-gray-900 md:text-4xl">
                {movie.title}
                <AgeRatingBadge rating={movie.ageRating} className="text-base" />
              </h1>

              <p className="flex flex-wrap gap-x-6 gap-y-1 text-gray-700 md:text-lg">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="text-brand h-5 w-5" aria-hidden />
                  {movie.durationMinutes} phút
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="text-brand h-5 w-5" aria-hidden />
                  {formatVnDate(movie.releaseDate)}
                </span>
              </p>

              <dl className="grid grid-cols-[auto_1fr] items-start gap-x-6 gap-y-3 md:text-lg">
                {(
                  [
                    ['Thể loại', movie.genres.map((g) => g.name)],
                    ['Đạo diễn', movie.director ? [movie.director] : []],
                    ['Diễn viên', movie.castMembers?.split(',').map((name) => name.trim()) ?? []],
                    ['Ngôn ngữ', movie.subtitle ? [movie.subtitle] : []],
                  ] as const
                )
                  .filter(([, values]) => values.length > 0)
                  .map(([label, values]) => (
                    <Fragment key={label}>
                      <dt className="py-1.5 text-gray-500">{label}:</dt>
                      <dd className="flex flex-wrap gap-2">
                        {values.map((value) => (
                          <span
                            key={value}
                            className="rounded-lg border border-gray-300 px-4 py-1.5"
                          >
                            {value}
                          </span>
                        ))}
                      </dd>
                    </Fragment>
                  ))}
              </dl>

              <ShareButton url={props.shareUrl} />
            </div>
          </div>

          <section aria-labelledby="showtimes-heading" className="mt-12">
            <h2 id="showtimes-heading" className={sectionHeading}>
              Lịch chiếu
            </h2>
            {movie.status === 'coming_soon' ? (
              <p className="mt-6 rounded-2xl bg-white px-4 py-8 text-center text-gray-600 shadow-sm">
                Phim sắp ra rạp từ {formatVnDate(movie.releaseDate)}. Lịch chiếu sẽ được cập nhật
                sớm.
              </p>
            ) : (
              <>
                <div className="border-brand mt-6 flex flex-col gap-4 border-b-2 pb-4 md:flex-row md:items-center">
                  <div role="group" aria-label="Ngày chiếu" className="flex flex-1 gap-2">
                    {props.dates.map((d, i) => (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={d === props.date}
                        onClick={() => props.onDateChange(d)}
                        className={cn(
                          'focus-visible:ring-ring min-w-0 flex-1 rounded-lg py-2.5 text-center leading-snug transition-colors focus-visible:ring-2 focus-visible:outline-none md:max-w-32',
                          d === props.date
                            ? 'bg-brand text-white'
                            : 'hover:text-brand text-gray-700',
                        )}
                      >
                        <span className="block truncate text-xs md:text-base">
                          {i === 0 ? 'Hôm nay' : formatVnWeekday(d)}
                        </span>
                        <span className="block md:text-lg">{formatVnDayMonth(d)}</span>
                      </button>
                    ))}
                  </div>
                  <select
                    aria-label="Rạp"
                    value={props.cinemaId}
                    onChange={(e) => props.onCinemaChange(e.target.value)}
                    className="focus:border-brand rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-gray-900 outline-none md:w-64"
                  >
                    <option value="">Tất cả rạp</option>
                    {props.cinemas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mt-6">
                  <ShowtimeList showtimes={props.showtimes} now={props.now} />
                </div>
              </>
            )}
          </section>

          <section aria-labelledby="synopsis-heading" className="mt-12">
            <h2 id="synopsis-heading" className={sectionHeading}>
              Nội dung phim
            </h2>
            <div className="mt-4 space-y-3 text-justify leading-relaxed text-gray-700 md:text-lg">
              {(movie.synopsis ?? 'Nội dung phim đang được cập nhật.')
                .split('\n\n')
                .map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
            </div>
          </section>
        </div>

        <aside aria-labelledby="now-showing-heading">
          <h2 id="now-showing-heading" className={cn(sectionHeading, 'uppercase')}>
            Phim đang chiếu
          </h2>
          <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-1">
            {props.nowShowing.map((m) => (
              <li key={m.id}>
                <Link
                  to={`/movies/${m.id}`}
                  className="group focus-visible:ring-ring block rounded-xl focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                >
                  <div className="relative overflow-hidden rounded-xl shadow-md">
                    {/* landscape crop of the portrait poster until the API has backdrop images */}
                    <MoviePoster
                      movie={m}
                      className="aspect-video object-[center_20%] transition-transform duration-300 group-hover:scale-105"
                    />
                    <AgeRatingBadge
                      rating={m.ageRating}
                      className="absolute right-2 bottom-2 text-sm"
                    />
                    <span
                      aria-hidden
                      className="absolute inset-0 grid place-items-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                    >
                      <span className="bg-brand inline-flex items-center gap-2 rounded-lg px-5 py-2.5 font-semibold text-white">
                        <Ticket className="h-5 w-5" />
                        Mua vé
                      </span>
                    </span>
                  </div>
                  <p className="group-hover:text-brand mt-3 font-semibold text-gray-900 md:text-lg">
                    {m.title}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}

const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
// the share page lives on the API origin, outside /api/v1 (falls back to window origin for same-site proxy paths like "/api/v1")
const RAW_API_ORIGIN = (metaEnv?.['VITE_API_BASE_URL'] || 'http://localhost:3000/api/v1').replace(
  /\/api\/v1\/?$/,
  '',
);
const API_ORIGIN = RAW_API_ORIGIN || (typeof window !== 'undefined' ? window.location.origin : '');

export function Component() {
  const { movieId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const dates = nextVnDates(7);
  const date = params.get('date') ?? dates[0]!;
  const cinemaId = params.get('cinemaId') ?? '';

  const movieQuery = useMovieDetailQuery(movieId);
  // 400 = malformed id, 404 = unknown id: both mean "no such movie", not a retryable failure
  const notFound =
    movieQuery.error instanceof ApiClientError &&
    (movieQuery.error.status === 400 || movieQuery.error.status === 404);
  const cinemasQuery = useCinemasQuery();
  const showtimesQuery = useShowtimesQuery(
    { movieId, date, cinemaId: cinemaId || undefined, status: 'on_sale' },
    movieId.length > 0,
  );
  const nowShowingQuery = useMoviesQuery({ status: 'now_showing', limit: 12 });

  const updateParam = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: false },
    );

  return (
    <MovieDetailView
      movie={movieQuery.data}
      isLoading={movieQuery.isLoading}
      isError={movieQuery.isError && !notFound}
      onRetry={() => void movieQuery.refetch()}
      shareUrl={`${API_ORIGIN}/share/movies/${encodeURIComponent(movieId)}`}
      dates={dates}
      date={date}
      onDateChange={(d) => updateParam('date', d)}
      cinemas={cinemasQuery.data ?? []}
      cinemaId={cinemaId}
      onCinemaChange={(c) => updateParam('cinemaId', c)}
      showtimes={showtimesQuery.data ?? []}
      nowShowing={(nowShowingQuery.data?.items ?? []).filter((m) => m.id !== movieId)}
      now={Date.now()}
    />
  );
}
