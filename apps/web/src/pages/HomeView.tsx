import { CalendarDays, Ticket } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { AgeRatingBadge, MovieCard, MoviePoster } from '@/components/movie/MovieCard';
import { MovieSearch } from '@/components/movie/MovieSearch';
import type { CatalogMovie } from '@/data/catalog.mock';
import { cn } from '@/lib/utils';

const TABS = [
  { id: 'now_showing', label: 'Phim đang chiếu' },
  { id: 'coming_soon', label: 'Phim sắp chiếu' },
] as const;

interface HomeViewProps {
  featured: CatalogMovie | undefined;
  nowShowing: CatalogMovie[];
  comingSoon: CatalogMovie[];
  search: string;
  onSearchChange: (value: string) => void;
  suggestions: CatalogMovie[];
  onPickMovie: (movie: CatalogMovie) => void;
  onSubmitSearch: (value: string) => void;
}

/** Home page: featured banner, autocomplete search and now-showing / coming-soon tabs. */
export function HomeView({
  featured,
  nowShowing,
  comingSoon,
  search,
  onSearchChange,
  suggestions,
  onPickMovie,
  onSubmitSearch,
}: HomeViewProps) {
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
      {featured && (
        <section
          aria-labelledby="featured-title"
          className="from-brand-dark to-brand relative overflow-hidden rounded-3xl bg-gradient-to-br text-white shadow-lg"
        >
          {featured.posterUrl && (
            <img
              src={featured.posterUrl}
              alt=""
              className="absolute inset-0 h-full w-full object-cover opacity-20 blur-sm"
            />
          )}
          <div className="relative flex flex-col gap-6 p-6 sm:flex-row sm:items-center md:p-10">
            <div className="w-32 shrink-0 overflow-hidden rounded-2xl shadow-xl sm:w-44 md:w-52">
              <MoviePoster movie={featured} />
            </div>
            <div className="space-y-3">
              <p className="text-sm font-semibold tracking-wide text-purple-200 uppercase">
                Phim nổi bật tại Aura Cinema
              </p>
              <h1 id="featured-title" className="text-3xl font-extrabold md:text-5xl">
                {featured.title}
              </h1>
              <p className="flex flex-wrap items-center gap-2 text-sm text-purple-100">
                <AgeRatingBadge rating={featured.ageRating} />
                <span>{featured.durationMinutes} phút</span>
                <span aria-hidden>·</span>
                <span>{featured.genres.map((g) => g.name).join(', ')}</span>
              </p>
              {featured.synopsis && (
                <p className="line-clamp-3 max-w-xl text-sm text-purple-50 md:text-base">
                  {featured.synopsis}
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
        </section>
      )}

      <section aria-label="Tìm phim" className="mx-auto max-w-2xl">
        <MovieSearch
          value={search}
          onValueChange={onSearchChange}
          suggestions={suggestions}
          onPick={onPickMovie}
          onSubmit={onSubmitSearch}
        />
      </section>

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
