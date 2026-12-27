import { useSearchParams } from 'react-router';
import { SCREEN_FORMATS } from '@/data/catalog.mock';
import {
  useCinemasQuery,
  useDebouncedValue,
  useMovieAutocompleteQuery,
  useMoviesQuery,
  useShowtimesQuery,
} from '@/hooks/use-catalog';
import { nextVnDates } from '@/lib/vn-time';
import { MoviesView, type MovieFilterKey } from './MoviesView';

const PAGE_SIZE = 8;

export function Component() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const filters: Record<MovieFilterKey, string> = {
    cinemaId: params.get('cinemaId') ?? '',
    date: params.get('date') ?? '',
    format: params.get('format') ?? '',
    timeSlot: params.get('timeSlot') ?? '',
  };
  const page = Math.max(1, Number(params.get('page')) || 1);

  const update = (changes: Record<string, string>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        if (!('page' in changes)) next.delete('page');
        return next;
      },
      { replace: false },
    );

  const debouncedQ = useDebouncedValue(q, 400).trim().replace(/\s+/g, ' ');
  const hasShowtimeFilter = Boolean(
    filters.cinemaId || filters.date || filters.format || filters.timeSlot,
  );

  const moviesQuery = useMoviesQuery({
    q: debouncedQ || undefined,
    page: hasShowtimeFilter ? 1 : page,
    limit: hasShowtimeFilter ? 100 : PAGE_SIZE,
  });
  const showtimesQuery = useShowtimesQuery(
    {
      cinemaId: filters.cinemaId || undefined,
      date: filters.date || undefined,
      format: filters.format || undefined,
      timeSlot: filters.timeSlot || undefined,
      status: 'on_sale',
      upcomingOnly: true,
      limit: 100,
    },
    hasShowtimeFilter,
  );
  const autocompleteQuery = useMovieAutocompleteQuery(q);
  const cinemasQuery = useCinemasQuery();

  const allMovies = moviesQuery.data?.items ?? [];
  const meta = moviesQuery.data?.meta;

  let visibleMovies = allMovies;
  let totalMovies = meta?.total ?? allMovies.length;
  let totalPages = Math.max(1, meta?.totalPages ?? 1);

  if (hasShowtimeFilter) {
    const now = Date.now();
    const movieIds = new Set(
      (showtimesQuery.data ?? []).filter((s) => Date.parse(s.startsAt) > now).map((s) => s.movieId),
    );
    const filtered = allMovies.filter((m) => movieIds.has(m.id));
    totalMovies = filtered.length;
    totalPages = Math.max(1, Math.ceil(totalMovies / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    visibleMovies = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  }

  return (
    <MoviesView
      search={q}
      onSearchChange={(value) => update({ q: value })}
      suggestions={autocompleteQuery.data ?? []}
      onPickMovie={(movie) => update({ q: movie.title })}
      filters={filters}
      onFilterChange={(key, value) => update({ [key]: value })}
      onClearFilters={() => setParams({}, { replace: false })}
      cinemas={cinemasQuery.data ?? []}
      dates={nextVnDates(7)}
      formats={SCREEN_FORMATS}
      movies={visibleMovies}
      totalMovies={totalMovies}
      page={Math.min(page, totalPages)}
      totalPages={totalPages}
      onPageChange={(p) => update({ page: p > 1 ? String(p) : '' })}
    />
  );
}
