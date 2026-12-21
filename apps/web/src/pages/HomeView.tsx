import { CalendarDays, ChevronLeft, ChevronRight, Ticket } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { AgeRatingBadge, MoviePoster } from '@/components/movie/MovieCard';
import type { CatalogMovie } from '@/data/catalog.mock';
import type { Promotion } from '@/data/promotions.mock';
import { formatVnDate } from '@/lib/format';
import { ringOffset } from '@/lib/ring-offset';
import { cn } from '@/lib/utils';

const TABS = [
  { id: 'now_showing', label: 'Phim đang chiếu' },
  { id: 'coming_soon', label: 'Phim sắp chiếu' },
] as const;

const MAX_SLIDES = 5;
const AUTOPLAY_MS = 5000;

const ARROW_CLASS =
  'absolute top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/30 text-white backdrop-blur-sm transition-colors hover:bg-black/50 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none md:h-12 md:w-12';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

/** Auto-rotating banner of now-showing movies; pauses on hover, keyboard focus, or prefers-reduced-motion. */
function FeaturedCarousel({ movies }: { movies: CatalogMovie[] }) {
  const slides = movies.slice(0, MAX_SLIDES);
  const count = slides.length;
  const [index, setIndex] = useState(0);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [focusPaused, setFocusPaused] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const paused = hoverPaused || focusPaused || reducedMotion;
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
      onMouseEnter={() => setHoverPaused(true)}
      onMouseLeave={() => setHoverPaused(false)}
      // mouse clicks also focus the buttons; only keyboard focus should stop autoplay
      onFocus={(e) => setFocusPaused(e.target.matches(':focus-visible'))}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocusPaused(false);
      }}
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
                    to={`/movies/${movie.id}`}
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

// same box as MainLayout's <main> for routes that are not full-bleed
const CONTENT_CLASS = 'mx-auto w-full px-4 md:max-w-[90%] md:px-6';

const SIDE_POSTERS = 3;
// horizontal spread per distance from the centre, in % of the stage width (before perspective shrink)
const SPREAD_CQW = [0, 23, 46, 65, 80];
// drag distance that moves the ring by one poster
const DRAG_STEP_PX = 180;

/** SPREAD_CQW interpolated, so posters glide smoothly while being dragged. */
function spreadCqw(abs: number): number {
  const lo = Math.min(Math.floor(abs), SPREAD_CQW.length - 1);
  const hi = Math.min(lo + 1, SPREAD_CQW.length - 1);
  return SPREAD_CQW[lo]! + (SPREAD_CQW[hi]! - SPREAD_CQW[lo]!) * (abs - lo);
}

// Chromium/Safari only; Firefox just shows the posters without the mirror floor.
const REFLECTION: CSSProperties = {
  WebkitBoxReflect: 'below 8px linear-gradient(transparent 70%, rgba(255, 255, 255, 0.28))',
};

const POSTER_CLASS =
  'absolute top-6 left-1/2 block w-[var(--poster-w)] overflow-hidden rounded-2xl shadow-2xl transition-[transform,opacity] duration-500 ease-out focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none motion-reduce:transition-none';

/** 3D cover-flow of posters on a mirror floor: side posters move to the centre, the centre one opens the movie. */
function MovieCoverflow({ movies }: { movies: CatalogMovie[] }) {
  // `slot` counts moves without wrapping, so every poster keeps sliding the same way round the ring
  const [slot, setSlot] = useState(0);
  const [drag, setDrag] = useState<{ x: number; dx: number } | null>(null);
  const activePoster = useRef<HTMLAnchorElement | null>(null);
  const shouldFocusPoster = useRef(false);
  const count = movies.length;
  const active = count > 0 ? ((slot % count) + count) % count : 0;
  // same number of posters on each side; with an even count the one opposite the centre shows on both
  const side = Math.min(SIDE_POSTERS, Math.floor(count / 2));

  useEffect(() => {
    if (!shouldFocusPoster.current) return;
    shouldFocusPoster.current = false;
    activePoster.current?.focus();
  }, [slot]);

  const current = movies[active];
  if (!current) return null;

  const pos = drag ? slot - drag.dx / DRAG_STEP_PX : slot;
  const moveTo = (next: number) => setSlot(next);
  const go = (step: number) => moveTo(slot + step);
  const endDrag = () => {
    if (!drag) return;
    moveTo(Math.round(pos));
    setDrag(null);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (count < 2) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    if (document.activeElement === activePoster.current) {
      shouldFocusPoster.current = true;
    }
    go(e.key === 'ArrowLeft' ? -1 : 1);
  };

  return (
    <div aria-roledescription="carousel" aria-label="Danh sách phim" onKeyDown={onKeyDown}>
      {/* poster + 8px gap + 30% reflection + top offset */}
      <div
        className="relative h-[calc(var(--poster-w)*1.95+2rem)] cursor-grab touch-pan-y overflow-hidden select-none [--poster-w:clamp(13rem,22vw,22rem)] active:cursor-grabbing"
        style={{ perspective: 1100, containerType: 'inline-size' }}
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button !== 0 || count <= 1) return;
          if (e.target instanceof Element && e.target.closest('button')) return;
          setDrag({ x: e.clientX, dx: 0 });
        }}
        onPointerMove={(e) => {
          if (!drag) return;
          if (e.buttons === 0) return endDrag();
          const dx = e.clientX - drag.x;
          // capture only once it is a real drag, so a plain click still reaches the poster link
          if (Math.abs(dx) > 5 && !e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          setDrag({ ...drag, dx });
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {/* one extra hidden slot past each edge so posters fade in/out instead of popping */}
        {Array.from({ length: 2 * side + 3 }, (_, k) => Math.round(pos) - side - 1 + k).map((s) => {
          const movie = movies[((s % count) + count) % count]!;
          const offset = s - pos;
          const abs = Math.abs(offset);
          const sign = Math.sign(offset);
          const isActive = s === slot;
          // keyed by slot so React keeps the element and the move animates
          return (
            <Link
              key={s}
              ref={isActive ? activePoster : undefined}
              to={`/movies/${encodeURIComponent(movie.id)}`}
              aria-label={`Xem chi tiết phim ${movie.title}`}
              aria-hidden={!isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={(e) => {
                if (isActive) return;
                e.preventDefault();
                moveTo(s);
              }}
              className={POSTER_CLASS}
              style={{
                ...REFLECTION,
                // wide screens spread by stage width (cqw); narrow ones fall back to poster-width steps
                transform: `translateX(calc(-50% + ${sign} * max(${abs * 45 + 25 * Math.min(abs, 1)}%, ${spreadCqw(abs)}cqw))) translateZ(${-abs * 200}px) rotateY(${-Math.max(-1, Math.min(1, offset)) * 28}deg)`,
                zIndex: SIDE_POSTERS + 1 - Math.round(abs),
                opacity:
                  Math.max(0, Math.min(1, side + 1 - abs)) *
                  (1 - Math.min(abs, SIDE_POSTERS) * 0.15),
                pointerEvents: abs > side ? 'none' : undefined,
                // follow the pointer 1:1 while dragging; animate only the snap afterwards
                transition: drag ? 'none' : undefined,
              }}
            >
              <MoviePoster movie={movie} />
            </Link>
          );
        })}

        {count > 1 && (
          <>
            <button
              type="button"
              aria-label="Phim trước"
              onClick={() => go(-1)}
              className={cn(ARROW_CLASS, 'left-2 md:left-6')}
            >
              <ChevronLeft className="h-6 w-6" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Phim tiếp theo"
              onClick={() => go(1)}
              className={cn(ARROW_CLASS, 'right-2 md:right-6')}
            >
              <ChevronRight className="h-6 w-6" aria-hidden />
            </button>
          </>
        )}
      </div>

      <div aria-live="polite" className="px-4 text-center">
        <p className="text-brand-dark text-xl font-bold tracking-wide uppercase md:text-3xl">
          {current.title}
        </p>
        <p className="text-muted-foreground mt-2 flex flex-wrap items-center justify-center gap-2 text-sm">
          <AgeRatingBadge rating={current.ageRating} />
          <span>{current.durationMinutes} phút</span>
          <span aria-hidden>·</span>
          <span>{current.genres.map((g) => g.name).join(', ')}</span>
        </p>
      </div>

      {count > 1 && (
        <div className="mt-6 flex flex-wrap justify-center gap-2 px-4">
          {movies.map((movie, i) => (
            <button
              key={movie.id}
              type="button"
              aria-label={`Xem phim ${i + 1}: ${movie.title}`}
              aria-current={i === active}
              onClick={() => moveTo(slot + ringOffset(i, active, count))}
              className={cn(
                'focus-visible:ring-brand h-2.5 w-2.5 rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none',
                i === active ? 'bg-brand' : 'bg-purple-200 hover:bg-purple-300',
              )}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface HomeViewProps {
  nowShowing: CatalogMovie[];
  comingSoon: CatalogMovie[];
  promotions: Promotion[];
}

/** Home page: auto-rotating now-showing banner, movie cover-flow, and promotions grid. */
export function HomeView({ nowShowing, comingSoon, promotions }: HomeViewProps) {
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
    <div className="space-y-8 py-6 md:space-y-12">
      <h1 className="sr-only">Aura Cinema — Trang chủ</h1>
      <div className={CONTENT_CLASS}>
        <FeaturedCarousel movies={nowShowing} />
      </div>

      <section className="space-y-2">
        <div
          role="tablist"
          aria-label="Danh sách phim"
          className={cn(CONTENT_CLASS, 'flex justify-center gap-2')}
        >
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

        <div id="movie-tabpanel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {movies.length === 0 ? (
            <p className="text-muted-foreground py-10 text-center">Chưa có phim.</p>
          ) : (
            // keyed by tab so switching lists starts again from the first poster
            <MovieCoverflow key={tab} movies={movies} />
          )}
        </div>
      </section>

      {promotions.length > 0 && (
        <section aria-labelledby="promotions-title" className={cn(CONTENT_CLASS, 'space-y-6')}>
          <h2 id="promotions-title" className="text-brand-dark text-2xl font-extrabold md:text-3xl">
            Khuyến mãi
            <span aria-hidden className="bg-brand mt-2 block h-1 w-16 rounded-full" />
          </h2>
          <ul className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {promotions.map((promo) => (
              <li key={promo.id} className="space-y-3">
                <div
                  aria-hidden
                  className="flex aspect-[16/9] items-center justify-center rounded-2xl p-6 text-center text-lg font-bold text-white shadow-md"
                  style={{ backgroundColor: promo.color }}
                >
                  {promo.title}
                </div>
                <div className="space-y-1">
                  <time dateTime={promo.publishedAt} className="text-muted-foreground text-sm">
                    {formatVnDate(promo.publishedAt)}
                  </time>
                  <h3 className="text-brand-dark line-clamp-2 font-semibold uppercase md:text-lg">
                    {promo.title}
                  </h3>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
