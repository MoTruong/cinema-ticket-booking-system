import { CalendarDays, ChevronLeft, ChevronRight, Ticket } from 'lucide-react';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { AgeRatingBadge, MovieCard, MoviePoster } from '@/components/movie/MovieCard';
import type { CatalogMovie } from '@/data/catalog.mock';
import { cn } from '@/lib/utils';

const TABS = [
  { id: 'now_showing', label: 'Phim đang chiếu' },
  { id: 'coming_soon', label: 'Phim sắp chiếu' },
] as const;

const MAX_SLIDES = 5;
const AUTOPLAY_MS = 2500;

const ARROW_CLASS =
  'absolute top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur-sm transition-colors hover:bg-black/50 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none md:h-12 md:w-12';

/** Auto-rotating banner of now-showing movies; pauses only while a keyboard user is focused inside. */
function FeaturedCarousel({ movies }: { movies: CatalogMovie[] }) {
  const slides = movies.slice(0, MAX_SLIDES);
  const count = slides.length;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const active = count > 0 ? index % count : 0;

  // keyed on `active` so a manual click restarts the countdown
  useEffect(() => {
    if (paused || count < 2) return;
    const timer = setTimeout(() => setIndex((active + 1) % count), AUTOPLAY_MS);
    return () => clearTimeout(timer);
  }, [active, paused, count]);

  if (count === 0) return null;
  const go = (step: number) => setIndex((active + step + count) % count);

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Phim nổi bật tại Aura Cinema"
      className="from-brand-dark to-brand relative overflow-hidden rounded-3xl bg-gradient-to-br text-white shadow-lg"
      // mouse clicks also focus the buttons; only keyboard focus should stop autoplay
      onFocus={(e) => setPaused(e.target.matches(':focus-visible'))}
      onBlur={() => setPaused(false)}
    >
      <div
        className="flex transition-transform duration-700 ease-out motion-reduce:transition-none"
        style={{ transform: `translateX(-${active * 100}%)` }}
      >
        {slides.map((movie, i) => (
          <div
            key={movie.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} / ${count}: ${movie.title}`}
            aria-hidden={i !== active}
            inert={i !== active}
            className="relative w-full shrink-0"
          >
            {movie.posterUrl && (
              <img
                src={movie.posterUrl}
                alt=""
                className="absolute inset-0 h-full w-full object-cover opacity-20 blur-sm"
              />
            )}
            <div className="relative flex flex-col gap-6 px-14 pt-6 pb-12 sm:flex-row sm:items-center md:px-20 md:pt-10 md:pb-14">
              <div className="w-32 shrink-0 overflow-hidden rounded-2xl shadow-xl sm:w-44 md:w-52">
                <MoviePoster movie={movie} />
              </div>
              <div className="space-y-3">
                <p className="text-sm font-semibold tracking-wide text-purple-200 uppercase">
                  Phim nổi bật tại Aura Cinema
                </p>
                <h2 className="text-3xl font-extrabold md:text-5xl">{movie.title}</h2>
                <p className="flex flex-wrap items-center gap-2 text-sm text-purple-100">
                  <AgeRatingBadge rating={movie.ageRating} />
                  <span>{movie.durationMinutes} phút</span>
                  <span aria-hidden>·</span>
                  <span>{movie.genres.map((g) => g.name).join(', ')}</span>
                </p>
                {movie.synopsis && (
                  <p className="line-clamp-3 max-w-xl text-sm text-purple-50 md:text-base">
                    {movie.synopsis}
                  </p>
                )}
                <div className="flex flex-wrap gap-3 pt-2">
                  <Link
                    to="/showtimes"
                    className="text-brand-dark inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold transition-colors hover:bg-purple-100"
                  >
                    <Ticket className="h-4 w-4" aria-hidden />
                    Đặt vé ngay
                  </Link>
                  <Link
                    to="/movies"
                    className="inline-flex items-center gap-2 rounded-xl border border-white/60 px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-white/10"
                  >
                    <CalendarDays className="h-4 w-4" aria-hidden />
                    Xem tất cả phim
                  </Link>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {count > 1 && (
        <>
          <button
            type="button"
            aria-label="Phim trước"
            onClick={() => go(-1)}
            className={cn(ARROW_CLASS, 'left-2 md:left-4')}
          >
            <ChevronLeft className="h-6 w-6" aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Phim tiếp theo"
            onClick={() => go(1)}
            className={cn(ARROW_CLASS, 'right-2 md:right-4')}
          >
            <ChevronRight className="h-6 w-6" aria-hidden />
          </button>
          <div className="absolute inset-x-0 bottom-4 flex justify-center gap-2">
            {slides.map((movie, i) => (
              <button
                key={movie.id}
                type="button"
                aria-label={`Xem phim ${i + 1}: ${movie.title}`}
                aria-current={i === active}
                onClick={() => setIndex(i)}
                className={cn(
                  'h-2 rounded-full transition-all focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none',
                  i === active ? 'w-6 bg-white' : 'w-2 bg-white/50 hover:bg-white/80',
                )}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

interface HomeViewProps {
  nowShowing: CatalogMovie[];
  comingSoon: CatalogMovie[];
}

/** Home page: auto-rotating now-showing banner and now-showing / coming-soon tabs. */
export function HomeView({ nowShowing, comingSoon }: HomeViewProps) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('now_showing');
  const movies = tab === 'now_showing' ? nowShowing : comingSoon;

  // WAI-ARIA tabs: left/right arrows move between tabs
  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const next = tab === 'now_showing' ? 'coming_soon' : 'now_showing';
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <div className="space-y-8 md:space-y-12">
      <h1 className="sr-only">Aura Cinema — Trang chủ</h1>
      <FeaturedCarousel movies={nowShowing} />

      <section className="space-y-5">
        <div role="tablist" aria-label="Danh sách phim" className="flex justify-center gap-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              aria-controls="movie-tabpanel"
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              onKeyDown={onTabKeyDown}
              className={cn(
                'focus-visible:ring-ring rounded-full px-5 py-2 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:outline-none md:text-base',
                tab === t.id
                  ? 'bg-brand text-white'
                  : 'text-brand-dark border border-purple-200 bg-white/60 hover:bg-white',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div
          id="movie-tabpanel"
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4"
        >
          {movies.length === 0 ? (
            <p className="text-muted-foreground col-span-full py-10 text-center">Chưa có phim.</p>
          ) : (
            movies.map((movie) => <MovieCard key={movie.id} movie={movie} />)
          )}
        </div>
      </section>
    </div>
  );
}
